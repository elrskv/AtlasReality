using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 14: a dry run answers as usual and leaves no rows - neither new ones nor changed ones; the trail still moves.
/// Every write address is driven to its write: a new question, the first asking of a suggested one (it updates its row),
/// the first entry into a star.
/// </summary>
public sealed class DryRunTests(TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task Writes_with_dry_leave_no_rows() => await DryWritesAsync(this, "?dry=true");

    /// <summary>
    /// The three writes; <paramref name="dry"/> is the query that asks for a dry run, empty on an instance that cannot write.
    /// </summary>
    internal static async Task DryWritesAsync(ScenarioTest test, string dry)
    {
        IReadOnlyDictionary<string, long> before = await test.AtlasRows();
        (int question, int n, int suggestion) = await test.UnaskedSuggestion();
        int star = await test.Unvisited();

        QuestionView asked = await ReadAsync<QuestionView>(
            await test.Http.PostAsJsonAsync($"/api/questions{dry}", new { question = "Вопрос с выдуманным знанием" }, Ct));
        QuestionView next = await ReadAsync<QuestionView>(await test.Http.PostAsync($"/api/questions/{question}/next/{n}{dry}", null, Ct));
        Arrival flight = await ReadAsync<Arrival>(await test.Http.PostAsJsonAsync($"/api/trail/flights{dry}", new { to = star }, Ct));

        Assert.Equal(3, asked.Next.Count);
        Assert.Equal(suggestion, next.Id);
        Assert.NotEmpty(next.Route);
        Assert.True(flight.FirstVisit);
        Assert.Equal(star, (await ReadAsync<TrailView>(await test.Http.GetAsync("/api/trail", Ct))).StandingAt);
        Assert.Equal(before, await test.AtlasRows());
        Assert.True(await test.Scalar<bool>($"SELECT asked_at IS NULL AND answer IS NULL AND generation_id IS NULL FROM atlas.question " +
            $"WHERE id = {suggestion}"));
        Assert.Equal(0, await test.Visits(star));
    }
}

/// <summary>Criterion 14 for an instance with <c>Atlas:ForceDry=true</c>: no write address can write.</summary>
public sealed class ForceDryTests(
    TestDatabase database, ForceDryFactory factory) : ScenarioTest(database, factory), IClassFixture<ForceDryFactory>
{
    [Fact]
    public async Task Every_write_is_rolled_back() => await DryRunTests.DryWritesAsync(this, "");
}
