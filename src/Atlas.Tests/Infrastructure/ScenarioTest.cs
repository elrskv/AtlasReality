using System.Text.Json;
using System.Text.Json.Serialization;
using Atlas.Infrastructure.Persistence.Migrating;
using Npgsql;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// A scenario through HTTP on the test copy (backend standard, section 12). Rows the test adds are removed afterwards by
/// row watermarks; the client keeps cookies, so the session (the trail) lives across its requests.
/// </summary>
public abstract class ScenarioTest(TestDatabase database, AtlasFactory factory) : IAsyncLifetime
{
    protected static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) },
    };

    private RowWatermark? _mark;

    protected HttpClient Client { get; private set; } = null!;

    protected AtlasFactory Factory => factory;

    internal static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        _mark = await RowWatermark.TakeAsync(connection, Ct);
        Client = factory.CreateClient();
    }

    public async ValueTask DisposeAsync()
    {
        Client.Dispose();
        await BeforeCleanupAsync();
        await using NpgsqlConnection connection = await database.OpenAsync(CancellationToken.None);
        await _mark!.RestoreAsync(connection, CancellationToken.None);
        GC.SuppressFinalize(this);
    }

    /// <summary>Runs after the test, before its rows are cleaned: closes what the test may have left open.</summary>
    protected virtual Task BeforeCleanupAsync() => Task.CompletedTask;

    /// <summary>Rows in every table of schema atlas.</summary>
    protected async Task<IReadOnlyDictionary<string, long>> AtlasRowsAsync()
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        return await new RowCounts().ReadAsync(connection, Ct);
    }

    protected async Task<NpgsqlConnection> OpenAsync() => await database.OpenAsync(Ct);

    /// <summary>One value of a query on the test copy; the values are bound as $1, $2, ...; null binds a database null.</summary>
    protected async Task<T> ScalarAsync<T>(string sql, params object?[] values)
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        foreach (object? value in values)
        {
            command.Parameters.Add(new NpgsqlParameter { Value = value ?? DBNull.Value });
        }

        return (T)(await command.ExecuteScalarAsync(Ct))!;
    }

    /// <summary>A knowledge with an article about a thing that nobody has visited.</summary>
    protected Task<int> UnvisitedAsync(int skip = 0)
    {
        return ScalarAsync<int>($"""
            SELECT a.knowledge_id FROM draft.article a
            WHERE a.record_kind = 0 AND NOT EXISTS (SELECT 1 FROM atlas.visit v WHERE v.knowledge_id = a.knowledge_id)
            ORDER BY a.knowledge_id OFFSET {skip} LIMIT 1
            """);
    }

    /// <summary>An asked question with a suggested next one not asked yet: (the question, the n of that suggestion, its row).</summary>
    protected async Task<(int Question, int N, int Suggestion)> UnaskedSuggestionAsync()
    {
        int row = await ScalarAsync<int>("SELECT min(s.id) FROM atlas.question s JOIN atlas.question p ON p.id = s.parent_id WHERE " +
            "s.asked_at IS NULL AND p.asked_at IS NOT NULL");
        int parent = await ScalarAsync<int>($"SELECT parent_id FROM atlas.question WHERE id = {row}");
        int n = (int)await ScalarAsync<long>($"SELECT count(*) FROM atlas.question WHERE parent_id = {parent} AND id <= {row}");
        return (parent, n, row);
    }

    /// <summary>Visit rows of a knowledge.</summary>
    protected async Task<long> VisitsOfAsync(int knowledgeId)
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(
            "SELECT count(*) FROM atlas.visit WHERE knowledge_id = $1", connection) { Parameters = { new() { Value = knowledgeId } } };
        return (long)(await command.ExecuteScalarAsync(Ct))!;
    }

    /// <summary>The number of the knowledge with this title (the oldest if several).</summary>
    protected async Task<int> IdOfAsync(string title)
    {
        await using NpgsqlConnection connection = await database.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(
            "SELECT min(id) FROM atlas.knowledge WHERE title = $1", connection) { Parameters = { new() { Value = title } } };
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    internal static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        string body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {body}");
        return JsonSerializer.Deserialize<T>(body, Json)!;
    }

    // For the shared dry-run scenario, which runs on two factories.
    internal HttpClient Http => Client;

    internal Task<IReadOnlyDictionary<string, long>> AtlasRows() => AtlasRowsAsync();

    internal Task<(int Question, int N, int Suggestion)> UnaskedSuggestion() => UnaskedSuggestionAsync();

    internal Task<int> Unvisited() => UnvisitedAsync();

    internal Task<T> Scalar<T>(string sql) => ScalarAsync<T>(sql);

    internal Task<long> Visits(int knowledgeId) => VisitsOfAsync(knowledgeId);

    protected static async Task<string> ProblemTypeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("type").GetString()!;
}
