using System.Net.Http.Json;
using Atlas.Service.Features.Questions;
using Atlas.Service.Features.Travel;
using Atlas.Service.Tests.Infrastructure;

namespace Atlas.Service.Tests.Features;

/// <summary>Criterion 14: a dry run answers as usual and leaves no rows; the trail still moves.</summary>
public sealed class DryRunTests(TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory)
{
    [Fact]
    public async Task Writes_with_dry_leave_no_rows()
    {
        var before = await AtlasRowsAsync();

        var asked = await ReadAsync<QuestionView>(await Client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Вопрос с выдуманным знанием" }, Ct));
        var next = await Client.PostAsync($"/api/questions/{asked.Id}/next/1?dry=true", null, Ct);
        // The invented knowledge was rolled back with the question; "Свет" was not.
        var light = asked.Route[1].KnowledgeId;
        var flight = await ReadAsync<Arrival>(await Client.PostAsJsonAsync("/api/trail/flights?dry=true", new { to = light }, Ct));

        Assert.Equal(3, asked.Next.Count);
        Assert.Equal(light, flight.Knowledge.Id);
        Assert.Equal(light, (await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct))).StandingAt);
        Assert.Equal("not-found", await ProblemTypeAsync(next));
        Assert.Equal(before, await AtlasRowsAsync());
    }
}

/// <summary>Criterion 14 for an instance with <c>Atlas:ForceDry=true</c>: no write address can write.</summary>
public sealed class ForceDryTests(TestDatabase database, ForceDryFactory factory) : IClassFixture<ForceDryFactory>, IAsyncLifetime
{
    private readonly ScenarioOn _scenario = new(database, factory);

    public ValueTask InitializeAsync() => _scenario.InitializeAsync();

    public ValueTask DisposeAsync() => _scenario.DisposeAsync();

    [Fact]
    public async Task Every_write_is_rolled_back()
    {
        var before = await _scenario.RowsAsync();
        var client = _scenario.HttpClient;
        var ct = TestContext.Current.CancellationToken;

        var asked = await client.PostAsJsonAsync("/api/questions", new { question = "Отчего бывают приливы?" }, ct);
        var flight = await client.PostAsJsonAsync("/api/trail/flights", new { to = 1 }, ct);

        Assert.True(asked.IsSuccessStatusCode, await asked.Content.ReadAsStringAsync(ct));
        Assert.True(flight.IsSuccessStatusCode || flight.StatusCode == System.Net.HttpStatusCode.NotFound);
        Assert.Equal(before, await _scenario.RowsAsync());
    }

    /// <summary>The scenario base on another factory.</summary>
    private sealed class ScenarioOn(TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory)
    {
        public HttpClient HttpClient => Client;

        public Task<IReadOnlyDictionary<string, long>> RowsAsync() => AtlasRowsAsync();
    }
}
