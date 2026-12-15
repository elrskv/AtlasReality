using System.Net;
using System.Text;
using System.Text.Json;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Npgsql;

namespace Atlas.Tests.Features;

/// <summary>
/// What the tests of the number of submission share: the requests with <c>Idempotency-Key</c>, the AI of the test and its gates, and
/// the rows a test puts into the database itself.
/// </summary>
public abstract class SubmissionScenario(TestDatabase database, GatedFactory factory) : ScenarioTest(database, factory)
{
    private static readonly string[] NextQuestions = ["Первый вопрос?", "Второй вопрос?", "Третий вопрос?"];

    protected GateHooks Hooks { get; } = Cleared(factory);

    /// <summary>A text nobody asked before: the question is stored with it, and a test finds its rows by it.</summary>
    protected static string Fresh(string what = "Почему") => $"{what} {Guid.NewGuid():N}?";

    /// <summary>POST /api/questions with a number of submission (or none) and the given query string.</summary>
    protected Task<HttpResponseMessage> AskAsync(string text, Guid? key, string query = "", string? header = null)
        => SendAsync(HttpMethod.Post, "/api/questions" + query, key, header, JsonSerializer.Serialize(new { question = text }));

    /// <summary>POST /api/questions/{id}/next/{n} with a number of submission (or none).</summary>
    protected Task<HttpResponseMessage> AskNextAsync(int id, int n, Guid? key, string query = "")
        => SendAsync(HttpMethod.Post, $"/api/questions/{id}/next/{n}{query}", key, null, null);

    /// <summary>GET /api/questions/by-submission/{number}.</summary>
    protected Task<HttpResponseMessage> FindAsync(Guid key) => Client.GetAsync($"/api/questions/by-submission/{key}", Ct);

    protected async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, Guid? key, string? header, string? json)
    {
        using var request = new HttpRequestMessage(method, url);
        if (json is not null)
        {
            request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }

        if (header is not null || key is not null)
        {
            request.Headers.Add("Idempotency-Key", header ?? key!.Value.ToString());
        }

        return await Client.SendAsync(request, Ct);
    }

    /// <summary>The answer of the AI for a question: the route of the names, with the recorded answer and three next questions.</summary>
    protected static string Route(params string[] names)
    {
        var steps = names.Select(n => new { name = n, why = "Потому что." });
        return JsonSerializer.Serialize(new
        {
            answer = "Ответ.",
            route = steps,
            next = NextQuestions,
        });
    }

    protected static async Task<QuestionView> OkAsync(HttpResponseMessage response) => await ReadAsync<QuestionView>(response);

    /// <summary>Puts a question with a number of submission straight into the table, as another writer would.</summary>
    protected async Task<int> InsertQuestionAsync(Guid key, string fingerprint, string body)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            "INSERT INTO atlas.question (body, answer, asked_at, submission_id, submission_fingerprint) " +
            "VALUES ($1, 'Ответ записан другим.', now(), $2, $3) RETURNING id", connection)
        {
            Parameters = { new() { Value = body }, new() { Value = key }, new() { Value = fingerprint } },
        };
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    protected Task<long> CountAsync(string table, string where) => ScalarAsync<long>($"SELECT count(*) FROM atlas.{table} WHERE {where}");

    protected static void AssertNoStore(HttpResponseMessage response) =>
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());

    protected async Task<HttpResponseMessage> UntilAsync(Guid key, HttpStatusCode status)
    {
        for (int attempt = 0; attempt < 100; attempt++)
        {
            HttpResponseMessage response = await FindAsync(key);
            if (response.StatusCode == status)
            {
                return response;
            }

            await Task.Delay(100, Ct);
        }

        throw new Xunit.Sdk.XunitException($"GET by submission {key} did not become {status}");
    }

    protected async Task WaitForAiCallsAsync(int calls)
    {
        for (int attempt = 0; attempt < 300 && Hooks.AiCalls < calls; attempt++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(Hooks.AiCalls >= calls, $"the AI was asked {Hooks.AiCalls} times instead of {calls}");
    }

    // A late commit the test never let go (it failed first) is rolled back before the cleanup of the rows: a test after this one
    // must not run against its open transaction, and its rows must not be committed later (review of Fable, 0f8d9ab).
    protected override async Task BeforeCleanupAsync()
    {
        // First: from here on nothing a request of this test left running can commit; then every request ends before rows are restored.
        Hooks.Retire();
        await Hooks.AbandonLateCommitAsync();
        await Hooks.DrainAsync();
    }

    private static GateHooks Cleared(GatedFactory factory)
    {
        factory.Hooks.Reset();
        return factory.Hooks;
    }

    /// <summary>The AI that never answers: says it was asked, then waits until the call is cancelled.</summary>
    protected static async Task StallAsync(Gate asked, CancellationToken ct)
    {
        await asked.PassAsync(ct);
        await Task.Delay(Timeout.Infinite, ct);
    }

    protected static string FingerprintOf(string text) => SubmissionFingerprint.Of(SubmissionForm.Own(text));
}
