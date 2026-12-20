using System.Net;
using System.Text;
using System.Text.Json;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Features;

/// <summary>
/// Backend standard, section 6 and ADR 0008: every error code the service can produce, compared as the whole ProblemDetails
/// body - <c>type</c>, <c>title</c>, <c>status</c> and <c>detail</c>, and no other member. A client tells failures apart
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

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Знания 999999999 нет.");
    }

    [Fact]
    public async Task Invalid_input_from_the_validator_question_empty_after_cleaning()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "​​" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос пуст.");
    }

    [Fact]
    public async Task Invalid_input_from_the_validator_next_question_number()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/questions/1/next/4?dry=true", null, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Следующих вопросов три: номер от 1 до 3.");
    }

    [Fact]
    public async Task Invalid_input_from_the_validator_question_too_long()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = new string('я', 1001) }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос длиннее 1000 знаков.");
    }

    [Fact]
    public async Task Invalid_input_from_the_attribute_validation()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = (string?)null }, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Неверный запрос.");
    }

    [Fact]
    public async Task Invalid_input_from_the_attribute_validation_of_a_query()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/questions?size=0", Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Неверный запрос.");
    }

    // The attribute validation of the framework writes its own answer before the status-code pages can: it must still be the four
    // fields in Russian, whatever the Accept header says (constitution article 15, spec B001 clarifications 4 and 19).
    [Fact]
    public async Task Invalid_input_from_the_attribute_validation_for_a_client_that_accepts_only_html()
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/questions?size=0");
        request.Headers.Accept.ParseAdd("text/html");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Неверный запрос.");
    }

    [Fact]
    public async Task Json_binding_of_a_broken_body_keeps_its_detail_for_a_client_that_accepts_only_html()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new StringContent("{ not json", Encoding.UTF8, "application/json");
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true") { Content = content };
        request.Headers.Accept.ParseAdd("text/html");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Тело или параметр запроса не удаётся прочитать.");
    }

    // The JSON reader of the framework throws InvalidOperationException for a charset it does not know; the fault is the client's.
    [Fact]
    public async Task An_unknown_charset_of_the_body_is_invalid_input()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new ByteArrayContent("{\"question\":\"x\"}"u8.ToArray());
        content.Headers.TryAddWithoutValidation("Content-Type", "application/json; charset=unknown-encoding");

        HttpResponseMessage response = await client.PostAsync("/api/questions?dry=true", content, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Тело или параметр запроса не удаётся прочитать.");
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
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Тело или параметр запроса не удаётся прочитать.");
    }

    [Fact]
    public async Task Json_binding_of_a_wrong_type_is_invalid_input()
    {
        using HttpClient client = factory.CreateClient();
        using var content = new StringContent("{\"to\":\"5\"}", Encoding.UTF8, "application/json");

        HttpResponseMessage response = await client.PostAsync("/api/trail/flights?dry=true", content, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Тело или параметр запроса не удаётся прочитать.");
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
            response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Тело или параметр запроса не удаётся прочитать.");
    }

    [Fact]
    public async Task Not_found_from_an_endpoint_without_a_question()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/questions/2000000000", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Вопроса 2000000000 нет.");
    }

    [Fact]
    public async Task Not_found_from_an_endpoint_without_a_knowledge()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/knowledge/2000000000", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Знания 2000000000 нет.");
    }

    [Fact]
    public async Task Not_found_from_a_handler_flight_to_an_unknown_knowledge()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/trail/flights?dry=true", new { to = 2000000000 }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Знания 2000000000 нет.");
    }

    [Fact]
    public async Task Not_found_from_a_handler_next_question_of_an_unknown_question()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/questions/2000000000/next/1?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Вопроса 2000000000 нет.");
    }

    [Fact]
    public async Task Not_found_from_the_framework_for_an_unknown_address()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/api/nothing-here", Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    [Fact]
    public async Task Nothing_behind_in_a_new_session()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", "Позади ничего нет.");
    }

    [Fact]
    public async Task Ai_bad_answer_when_the_answer_is_off_the_form()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/api/questions?dry=true", new { question = "Вопрос, на который ИИ отвечает не по форме" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadGateway, "ai-bad-answer", "ИИ ответил не по форме",
            "ИИ ответил не по форме: в нём нет объекта JSON.");
    }

    [Fact]
    public async Task Ai_unavailable_when_nothing_is_recorded()
    {
        using var unavailable = new FakeAiFactory(missingReplayDir: true);
        using HttpClient client = unavailable.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadGateway, "ai-unavailable", "ИИ недоступен", Expect.Any);
        Assert.StartsWith("Нет папки записанных ответов ", await Expect.DetailAsync(response), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Ai_timeout_when_the_command_does_not_answer_in_time()
    {
        using var slow = new FakeAiFactory(slowCommand: true);
        using HttpClient client = slow.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
    }

    [Fact]
    public async Task Unexpected_when_something_breaks_and_nothing_inside_is_shown()
    {
        using var broken = new FakeAiFactory(brokenReplayFile: true);
        using HttpClient client = broken.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.InternalServerError, "unexpected", "Неожиданная ошибка",
            "Неожиданная ошибка сервиса. Подробности — в журнале.");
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

    // Spec B001, clarification 4: ProblemDetails with no additional fields.
    private static readonly string[] Always = ["detail", "status", "title", "type"];

    public static async Task AssertAsync(
        HttpResponseMessage response, HttpStatusCode status, string type, string title, string detail)
    {
        string body = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var json = JsonElement.Parse(body);
        string[] members = json.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToArray();
        Assert.True(
            Always.SequenceEqual(members), $"members {string.Join(", ", members)} instead of {string.Join(", ", Always)}: {body}");
        Assert.Equal(type, json.GetProperty("type").GetString());
        Assert.Equal(title, json.GetProperty("title").GetString());
        Assert.Equal((int)status, json.GetProperty("status").GetInt32());
        if (detail != Any)
        {
            Assert.Equal(detail, json.GetProperty("detail").GetString());
        }
    }

    public static async Task<string> DetailAsync(HttpResponseMessage response)
    {
        return JsonElement.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).GetProperty("detail").GetString()!;
    }
}
