using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Atlas.Service.Data.Migrating;
using Npgsql;

namespace Atlas.Service.Tests.Infrastructure;

/// <summary>
/// A scenario through HTTP on the test copy (backend standard, section 12). Rows the test adds are removed afterwards by
/// row watermarks; the client keeps cookies, so the session (the trail) lives across its requests.
/// </summary>
public abstract class ScenarioTest(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>, IAsyncLifetime
{
    protected static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) },
    };

    private RowWatermark? _mark;

    protected HttpClient Client { get; private set; } = null!;

    protected AtlasFactory Factory => factory;

    protected static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await using var connection = await database.OpenAsync(Ct);
        _mark = await RowWatermark.TakeAsync(connection, Ct);
        Client = factory.CreateClient();
    }

    public async ValueTask DisposeAsync()
    {
        Client.Dispose();
        await using var connection = await database.OpenAsync(CancellationToken.None);
        await _mark!.RestoreAsync(connection, CancellationToken.None);
        GC.SuppressFinalize(this);
    }

    /// <summary>Rows in every table of schema atlas.</summary>
    protected async Task<IReadOnlyDictionary<string, long>> AtlasRowsAsync()
    {
        await using var connection = await database.OpenAsync(Ct);
        return await RowCounts.ReadAsync(connection, Ct);
    }

    protected async Task<NpgsqlConnection> OpenAsync() => await database.OpenAsync(Ct);

    /// <summary>Visit rows of a knowledge.</summary>
    protected async Task<long> VisitsOfAsync(int knowledgeId)
    {
        await using var connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT count(*) FROM atlas.visit WHERE knowledge_id = $1", connection) { Parameters = { new() { Value = knowledgeId } } };
        return (long)(await command.ExecuteScalarAsync(Ct))!;
    }

    /// <summary>The number of the knowledge with this title (the oldest if several).</summary>
    protected async Task<int> IdOfAsync(string title)
    {
        await using var connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand("SELECT min(id) FROM atlas.knowledge WHERE title = $1", connection) { Parameters = { new() { Value = title } } };
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    protected static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {body}");
        return JsonSerializer.Deserialize<T>(body, Json)!;
    }

    protected static async Task<string> ProblemTypeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("type").GetString()!;
}
