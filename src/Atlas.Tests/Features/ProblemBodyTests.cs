using System.Net;
using System.Text;
using System.Text.Json;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Features;

/// <summary>
/// Backend standard, section 6 and ADR 0008: every error code the service can produce, compared as the whole ProblemDetails
/// body - <c>type</c>, <c>title</c>, <c>status</c>, <c>detail</c> and the set of the other members. A client tells failures apart
/// by these, so refactoring how errors are raised (exceptions instead of values) must not move a single character.
/// </summary>
/// <remarks>Every POST carries <c>?dry=true</c>: if a replay key stops matching and a call reaches its write, it is rolled back.</remarks>
public sealed class ProblemBodyTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // A client that accepts no JSON must still get the status of the failure, not a bare 500.
    [Fact]
    public async Task A_client_that_accepts_only_html_still_gets_the_problem()
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/knowledge/999999999");
        request.Headers.Accept.ParseAdd("text/html");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not found", "Знания 999999999 нет.", ["traceId"]);
    }

    [Fact]
    public async Task Invalid_input_from_the_validator_question_empty_after_cleaning()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "​​" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input", "Вопрос пуст.", ["traceId"]);
    }

    [Fact]
    public async Task Invalid_input_from_the_validator_next_question_number()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/questions/1/next/4?dry=true", null, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input", "Следующих вопросов три: номер от 1 до 3.", ["traceId"]);
    }

    [Fact]
    public async Task Invalid_input_from_the_attribute_validation()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = new string('я', 1001) }, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "One or more validation errors occurred.", "Неверный запрос.",
            ["errors", "traceId"]);
    }

    [Fact]
    public async Task Invalid_input_from_the_attribute_validation_of_a_query()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/questions?size=0", Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "One or more validation errors occurred.", "Неверный запрос.",
            ["errors", "traceId"]);
    }

    // The framework raises BadHttpRequestException when the body cannot be bound; it is invalid input (plan B001, "Ошибки"), not
    // unexpected.
    [Fact]
    public async Task Json_binding_of_a_broken_body_is_invalid_input()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new StringContent("{ not json", Encoding.UTF8, "application/json");

        HttpResponseMessage response = await client.PostAsync("/api/questions?dry=true", content, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input", "Тело или параметр запроса не удаётся прочитать.",
            ["errors", "traceId"]);
    }

    [Fact]
    public async Task Json_binding_of_a_wrong_type_is_invalid_input()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new StringContent("{\"to\":\"5\"}", Encoding.UTF8, "application/json");

        HttpResponseMessage response = await client.PostAsync("/api/trail/flights?dry=true", content, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input", "Тело или параметр запроса не удаётся прочитать.",
            ["errors", "traceId"]);
    }

    // The contract must not depend on the environment: Minimal API throws on a bad request in Development by default.
    [Fact]
    public async Task Json_binding_of_a_broken_body_is_invalid_input_in_development_too()
    {
        using var development = new DevelopmentFactory();
        using HttpClient client = development.CreateClient();
        using var content = new StringContent("{ not json", Encoding.UTF8, "application/json");

        HttpResponseMessage response = await client.PostAsync("/api/questions?dry=true", content, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input", "Тело или параметр запроса не удаётся прочитать.",
            ["errors", "traceId"]);
    }

    // No Content-Type the endpoint can bind: the framework answers 415, which is neither invalid input nor unexpected.
    [Fact]
    public async Task A_body_of_an_unsupported_media_type_keeps_its_status()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new StringContent("hello", Encoding.UTF8, "text/plain");

        HttpResponseMessage response = await client.PostAsync("/api/questions?dry=true", content, Ct);

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
        string body = await response.Content.ReadAsStringAsync(Ct);
        var json = JsonElement.Parse(body);
        Assert.Equal("https://tools.ietf.org/html/rfc9110#section-15.5.16", json.GetProperty("type").GetString());
        Assert.Equal("Unsupported Media Type", json.GetProperty("title").GetString());
    }

    [Fact]
    public async Task Not_found_from_an_endpoint_without_a_question()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/questions/2000000000", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not found", "Вопроса 2000000000 нет.", ["traceId"]);
    }

    [Fact]
    public async Task Not_found_from_an_endpoint_without_a_knowledge()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/knowledge/2000000000", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not found", "Знания 2000000000 нет.", ["traceId"]);
    }

    [Fact]
    public async Task Not_found_from_a_handler_flight_to_an_unknown_knowledge()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/trail/flights?dry=true", new { to = 2000000000 }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not found", "Знания 2000000000 нет.", ["traceId"]);
    }

    [Fact]
    public async Task Not_found_from_a_handler_next_question_of_an_unknown_question()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/questions/2000000000/next/1?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not found", "Вопроса 2000000000 нет.", ["traceId"]);
    }

    [Fact]
    public async Task Not_found_from_the_framework_for_an_unknown_address()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/nothing-here", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Not Found", "Такого адреса нет.", ["traceId"]);
    }

    [Fact]
    public async Task Nothing_behind_in_a_new_session()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.Conflict, "nothing-behind", "Nothing behind", "Позади ничего нет.", ["traceId"]);
    }

    [Fact]
    public async Task Ai_bad_answer_when_the_answer_is_off_the_form()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = "Вопрос, на который ИИ отвечает не по форме" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadGateway, "ai-bad-answer", "The AI answered in a wrong form",
            "ИИ ответил не по форме: в нём нет объекта JSON.", ["traceId"]);
    }

    [Fact]
    public async Task Ai_unavailable_when_nothing_is_recorded()
    {
        using var unavailable = new FakeAiFactory(missingReplayDir: true);
        using HttpClient client = unavailable.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadGateway, "ai-unavailable", "The AI is unavailable", Expect.Any, ["traceId"]);
        Assert.StartsWith("Нет папки записанных ответов ", await Expect.DetailAsync(response), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Ai_timeout_when_the_command_does_not_answer_in_time()
    {
        using var slow = new FakeAiFactory(slowCommand: true);
        using HttpClient client = slow.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "The AI did not answer in time", "ИИ не ответил за 10 с.", ["traceId"]);
    }

    [Fact]
    public async Task Unexpected_when_something_breaks_and_nothing_inside_is_shown()
    {
        using var broken = new FakeAiFactory(brokenReplayFile: true);
        using HttpClient client = broken.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.InternalServerError, "unexpected", "Internal Server Error",
            "Неожиданная ошибка сервиса. Подробности — в журнале.", ["traceId"]);
    }
}

/// <summary>The service in the Development environment: its framework defaults differ from Test.</summary>
internal sealed class DevelopmentFactory : AtlasFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseEnvironment("Development");
    }
}

/// <summary>The service with a fake AI: never the real one, never a call that costs the subscription.</summary>
internal sealed class FakeAiFactory(bool missingReplayDir = false, bool slowCommand = false, bool brokenReplayFile = false) : AtlasFactory
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "atlas-fake-ai-" + Guid.NewGuid().ToString("N"));

    protected override IReadOnlyDictionary<string, string?> Extra => Build();

    private Dictionary<string, string?> Build()
    {
        var extra = new Dictionary<string, string?>();
        if (missingReplayDir)
        {
            extra["Atlas:Ai:ReplayDir"] = Path.Combine(_dir, "missing");
        }

        if (brokenReplayFile)
        {
            Directory.CreateDirectory(_dir);
            File.WriteAllText(Path.Combine(_dir, "route-broken.json"), "this is not json");
            extra["Atlas:Ai:ReplayDir"] = _dir;
        }
        if (slowCommand)
        {
            Directory.CreateDirectory(_dir);
            string command = Path.Combine(_dir, "claude.cmd");
            File.WriteAllText(command, "@echo off\r\nping -n 120 127.0.0.1 >nul\r\n");
            extra["Atlas:Ai:Mode"] = "Cli";
            extra["Atlas:Ai:Command"] = command;
            extra["Atlas:Ai:TimeoutSeconds"] = "10";
        }
        return extra;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }
}

/// <summary>Compares a whole ProblemDetails body.</summary>
internal static class Expect
{
    public const string Any = "<any>";

    private static readonly string[] Always = ["status", "title", "type", "detail"];

    public static async Task AssertAsync(
        HttpResponseMessage response, HttpStatusCode status, string type, string title, string detail, string[] others)
    {
        string body = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var json = JsonElement.Parse(body);
        string[] members = json.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToArray();
        string[] expected = Always.Concat(others).Order(StringComparer.Ordinal).ToArray();
        Assert.True(
            expected.SequenceEqual(members), $"members {string.Join(", ", members)} instead of {string.Join(", ", expected)}: {body}");
        Assert.Equal(type, json.GetProperty("type").GetString());
        Assert.Equal(title, json.GetProperty("title").GetString());
        Assert.Equal((int)status, json.GetProperty("status").GetInt32());
        if (detail != Any)
        {
            Assert.Equal(detail, json.GetProperty("detail").GetString());
        }

        if (others.Contains("traceId"))
        {
            Assert.False(string.IsNullOrWhiteSpace(json.GetProperty("traceId").GetString()));
        }

        if (others.Contains("errors"))
        {
            Assert.Equal(JsonValueKind.Object, json.GetProperty("errors").ValueKind);
        }
    }

    public static async Task<string> DetailAsync(HttpResponseMessage response)
    {
        return JsonElement.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).GetProperty("detail").GetString()!;
    }
}
