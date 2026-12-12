using System.Globalization;
using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// The home address of the service (spec B002, criteria 8, 10, 11, 12 for the home part, and 7 for what the service does for the phone),
/// on the in-memory server and a made-up home network (<see cref="HomeFactory"/>): the request names the address it came to and the
/// <c>Host</c> it carries, as a browser on the phone would send them. Nothing here reads the real network.
/// </summary>
public sealed class HomeAddressTests(TestDatabase database, HomeFactory factory)
    : ScenarioTest(database, factory), IClassFixture<HomeFactory>
{
    private const string Home = "192.168.50.10";

    private int Port => factory.Services.GetRequiredService<ListenPlan>().Port;

    private string HomePort => $"{Home}:{Port.ToString(CultureInfo.InvariantCulture)}";

    [Fact]
    public void The_plan_has_the_home_address_and_lets_its_names_in()
    {
        ListenPlan plan = factory.Services.GetRequiredService<ListenPlan>();

        Assert.Equal(TestNetwork.HomeAddress, plan.Home?.Address);
        Assert.Contains(Home, plan.Hosts);
        Assert.Contains($"http://{HomePort}", plan.Origins);
        Assert.DoesNotContain($"https://{HomePort}", plan.Origins);
    }

    // Criterion 10: the page that came from the home address asks with an Origin of its own and the request reaches the scenario.
    [Fact]
    public async Task A_dry_question_with_the_Origin_of_the_home_address_is_answered_as_in_B001()
    {
        using HttpRequestMessage request = Question($"http://{HomePort}");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        QuestionView asked = await ReadAsync<QuestionView>(response);
        Assert.Equal(5, asked.Route.Count);
    }

    // Criterion 11: the same request from a page of the same address over https (the service does not speak it) or of another one.
    [Theory]
    [InlineData("https://{home}")]
    [InlineData("http://192.168.50.11:{port}")]
    [InlineData("http://{home}.example.com")]
    [InlineData("http://192.168.50.10:1")]
    [InlineData("http://example.com")]
    [InlineData("null")]
    public async Task A_foreign_origin_is_403_forbidden_origin_and_asks_no_one(string origin)
    {
        string foreign = origin
            .Replace("{home}", HomePort, StringComparison.Ordinal)
            .Replace("{port}", Port.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        using HttpRequestMessage request = Question(foreign);

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", "Запрос с чужого сайта отклонён.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    // Criterion 12: the name of the home address is let in; any other, a neighbour in the subnet included, is 400.
    [Theory]
    [InlineData("{home}", HttpStatusCode.OK)]
    [InlineData("192.168.50.10", HttpStatusCode.OK)]
    [InlineData("localhost:{port}", HttpStatusCode.OK)]
    [InlineData("127.0.0.1:{port}", HttpStatusCode.OK)]
    [InlineData("192.168.50.11:{port}", HttpStatusCode.BadRequest)]
    [InlineData("example.com", HttpStatusCode.BadRequest)]
    [InlineData("[::1]:{port}", HttpStatusCode.BadRequest)]
    public async Task The_Host_of_the_home_address_is_answered_and_another_is_400(string host, HttpStatusCode expected)
    {
        string named = host
            .Replace("{home}", HomePort, StringComparison.Ordinal)
            .Replace("{port}", Port.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/sky");
        request.Headers.Host = named;
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, Home);

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        Assert.Equal(expected, response.StatusCode);
    }

    // Criterion 7: what the phone gets from the service: the sky data and the page of the sky.
    [Theory]
    [InlineData("/api/sky")]
    [InlineData("/")]
    public async Task The_home_address_answers_the_API_of_the_sky_and_the_root(string path)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Host = HomePort;
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, Home);

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        // The sky folder of the factory is empty: the page is the 503 text of B002, not a refusal of the address.
        Assert.Equal(path == "/" ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.OK, response.StatusCode);
    }

    // Criterion 8: the description and its page are for this PC only; from the home address they are 404, from 127.0.0.1 they open.
    [Theory]
    [InlineData("/swagger")]
    [InlineData("/swagger/index.html")]
    [InlineData("/openapi/v1.json")]
    public async Task The_description_and_its_page_are_404_on_the_home_address(string path)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Host = HomePort;
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, Home);

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    // Plan, order of steps: the origin check stands before the local-only one, so on the home address, where both refuse, a post from a
    // foreign site is 403 forbidden-origin, and the same post from the home page itself is the 404 of the local-only step.
    [Theory]
    [InlineData("http://example.com", HttpStatusCode.Forbidden)]
    [InlineData("http://{home}", HttpStatusCode.NotFound)]
    public async Task A_post_to_the_description_page_on_the_home_address_meets_the_origin_check_first(string origin, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/swagger");
        request.Headers.Host = HomePort;
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, Home);
        request.Headers.TryAddWithoutValidation("Origin", origin.Replace("{home}", HomePort, StringComparison.Ordinal));

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        if (expected == HttpStatusCode.Forbidden)
        {
            await Expect.AssertAsync(
                response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", "Запрос с чужого сайта отклонён.");
        }
        else
        {
            await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
        }
    }

    [Theory]
    [InlineData("/swagger/index.html")]
    [InlineData("/openapi/v1.json")]
    public async Task The_description_and_its_page_open_on_127_0_0_1_of_the_same_service(string path)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Host = $"127.0.0.1:{Port.ToString(CultureInfo.InvariantCulture)}";

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // Criterion 7, the writing path from the PC by the home address: the cookie of the trail is set without Secure (there is no https),
    // and the next read with it is the same trail.
    [Fact]
    public async Task A_flight_from_the_home_address_sets_the_cookie_without_Secure_and_the_trail_is_kept()
    {
        int star = await UnvisitedAsync();
        using HttpRequestMessage flight = FromHome($"http://{HomePort}", HttpMethod.Post, "/api/trail/flights?dry=true", new { to = star });

        HttpResponseMessage flown = await Client.SendAsync(flight, Ct);

        Assert.Equal(HttpStatusCode.OK, flown.StatusCode);
        IEnumerable<string> cookies = flown.Headers.GetValues("Set-Cookie");
        string cookie = Assert.Single(cookies, c => c.StartsWith(".atlas.session=", StringComparison.Ordinal));
        Assert.DoesNotContain("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        string kept = await (await Client.GetAsync("/api/trail", Ct)).Content.ReadAsStringAsync(Ct);
        using HttpClient stranger = factory.CreateClient();
        string empty = await (await stranger.GetAsync("/api/trail", Ct)).Content.ReadAsStringAsync(Ct);
        Assert.NotEqual(empty, kept);
    }

    // The report of the start names the home address and the address for the phone (spec B002, criterion 6, the log part).
    [Fact]
    public void The_report_of_the_start_names_the_address_for_the_phone()
    {
        _ = factory.Services;

        string line = Assert.Single(factory.Lines, l => l.StartsWith("Home network: home address", StringComparison.Ordinal));
        Assert.Contains(Home, line, StringComparison.Ordinal);
        Assert.Contains($"http://{HomePort}", line, StringComparison.Ordinal);
    }

    private HttpRequestMessage Question(string origin)
        => FromHome(origin, HttpMethod.Post, "/api/questions?dry=true", new { question = "Отчего бывают приливы?" });

    private HttpRequestMessage FromHome(string origin, HttpMethod method, string path, object body)
    {
        var request = new HttpRequestMessage(method, path) { Content = JsonContent.Create(body) };
        request.Headers.TryAddWithoutValidation("Origin", origin);
        request.Headers.Host = HomePort;
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, Home);
        return request;
    }
}
