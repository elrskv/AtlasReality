using System.Globalization;
using System.Net;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// Criteria 10 and 11 of spec B002 for the stage of the PC: a request that changes data and comes from a foreign site is refused
/// before it reaches the AI, the database or the trail; the refusal has the body of B001 for any <c>Accept</c>.
/// </summary>
public sealed class OriginTests(TestDatabase database, CountingAiFactory factory)
    : ScenarioTest(database, factory), IClassFixture<CountingAiFactory>
{
    private const string Detail = "Запрос с чужого сайта отклонён.";

    private int Port => factory.Services.GetRequiredService<ListenPlan>().Port;

    [Fact]
    public async Task A_request_without_Origin_and_with_an_own_one_passes()
    {
        string port = Port.ToString(CultureInfo.InvariantCulture);
        foreach (string? origin in new[] { null, $"http://localhost:{port}", $"http://127.0.0.1:{port}", $"HTTP://LOCALHOST:{port}" })
        {
            HttpResponseMessage response = await Send(HttpMethod.Post, "/api/trail/back?dry=true", origin);

            // Not 403: the request reaches the scenario, which has nothing behind in a new session.
            await Expect.AssertAsync(response, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", "Позади ничего нет.");
        }
    }

    [Theory]
    [InlineData("http://example.com", null)]
    [InlineData("null", null)]
    [InlineData("http://localhost:1", null)]
    [InlineData("https://localhost:{port}", null)]
    [InlineData("http://example.com", "text/html")]
    [InlineData("null", "text/html")]
    [InlineData("http://127.0.0.1:{port}.example.com", "application/xml")]
    public async Task A_foreign_origin_is_403_with_the_exact_body(string origin, string? accept)
    {
        string foreign = origin.Replace("{port}", Port.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);

        HttpResponseMessage response = await Send(HttpMethod.Post, "/api/trail/back?dry=true", foreign, accept);

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", Detail);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_repeated_Origin_header_is_refused_when_any_value_is_foreign(bool ownFirst)
    {
        string own = $"http://localhost:{Port.ToString(CultureInfo.InvariantCulture)}";
        string[] values = ownFirst ? [own, "http://example.com"] : ["http://example.com", own];
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/trail/back?dry=true");
        request.Headers.TryAddWithoutValidation("Origin", values);

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", Detail);
    }

    [Theory]
    [InlineData("post")]
    [InlineData("Post")]
    [InlineData("delete")]
    public async Task A_method_in_any_case_that_may_change_something_is_refused(string method)
    {
        HttpResponseMessage response = await Send(new HttpMethod(method), "/api/trail/back?dry=true", "http://example.com");

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", Detail);
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("PATCH")]
    [InlineData("DELETE")]
    public async Task Every_method_that_may_change_something_is_refused(string method)
    {
        HttpResponseMessage response = await Send(new HttpMethod(method), "/api/knowledge/1", "http://example.com");

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", Detail);
    }

    [Fact]
    public async Task A_refused_question_does_not_ask_the_AI_and_writes_nothing()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        int asked = factory.Calls;
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true")
        {
            Content = JsonContent.Create(new { question = "Отчего бывают приливы?" }),
        };
        request.Headers.TryAddWithoutValidation("Origin", "http://example.com");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(asked, factory.Calls);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_refused_flight_leaves_the_trail_as_it_was_and_sets_no_cookie()
    {
        int star = await UnvisitedAsync();
        int other = await UnvisitedAsync(1);
        HttpResponseMessage first = await Client.PostAsJsonAsync("/api/trail/flights?dry=true", new { to = star }, Ct);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        string trail = await (await Client.GetAsync("/api/trail", Ct)).Content.ReadAsStringAsync(Ct);

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/trail/flights?dry=true")
        {
            Content = JsonContent.Create(new { to = other }),
        };
        request.Headers.TryAddWithoutValidation("Origin", "http://example.com");
        HttpResponseMessage refused = await Client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.False(refused.Headers.Contains("Set-Cookie"));
        Assert.Equal(trail, await (await Client.GetAsync("/api/trail", Ct)).Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task A_refusal_has_no_cookie_for_a_client_without_a_session_too()
    {
        using HttpClient fresh = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/trail/back");
        request.Headers.TryAddWithoutValidation("Origin", "http://example.com");

        HttpResponseMessage response = await fresh.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    [Theory]
    [InlineData("/api/sky")]
    [InlineData("/api/trail")]
    public async Task A_read_with_a_foreign_origin_is_answered_and_says_nothing_of_cross_origin_access(string path)
    {
        HttpResponseMessage response = await Send(HttpMethod.Get, path, "http://example.com");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.DoesNotContain(response.Headers, h => h.Key.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task A_refusal_has_no_Access_Control_headers()
    {
        HttpResponseMessage response = await Send(HttpMethod.Post, "/api/trail/back", "http://example.com");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.DoesNotContain(response.Headers, h => h.Key.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Options_with_a_foreign_origin_is_not_refused()
    {
        HttpResponseMessage response = await Send(HttpMethod.Options, "/api/trail/back", "http://example.com");

        Assert.NotEqual(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task The_description_page_is_refused_a_post_from_a_foreign_site()
    {
        HttpResponseMessage response = await Send(HttpMethod.Post, "/swagger", "http://example.com", "text/html");

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", Detail);
    }

    [Theory]
    [InlineData("text/html")]
    [InlineData("application/json")]
    [InlineData("*/*")]
    [InlineData("image/png")]
    public async Task An_unknown_path_has_the_body_of_B001_for_any_Accept(string accept)
    {
        HttpResponseMessage response = await Send(HttpMethod.Get, "/no/such/page", null, accept);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    private Task<HttpResponseMessage> Send(HttpMethod method, string path, string? origin, string? accept = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (origin is not null)
        {
            request.Headers.TryAddWithoutValidation("Origin", origin);
        }

        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        return Client.SendAsync(request, Ct);
    }
}
