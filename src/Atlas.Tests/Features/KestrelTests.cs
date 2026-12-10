using System.Net;
using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// The endpoints of Kestrel come from the plan only (spec B002, "Адреса и договорённости"): the two ways round it stop the start. These
/// run on a real Kestrel, because the in-memory test server has no endpoints to refuse.
/// </summary>
public sealed class KestrelTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_service_listens_where_the_plan_says_and_answers()
    {
        using var factory = new KestrelFactory();
        factory.StartServer();
        using var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{factory.Port}") };

        HttpResponseMessage response = await client.GetAsync("/api/sky", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public void A_Kestrel_section_with_endpoints_stops_the_start()
    {
        using var factory = new KestrelFactory(("Kestrel:Endpoints:Extra:Url", "http://127.0.0.1:0"));

        Exception error = Assert.ThrowsAny<Exception>(factory.StartServer);

        Assert.Contains("Kestrel:Endpoints", Describe(error), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("true")]
    [InlineData("1")]
    public void PreferHostingUrls_stops_the_start(string value)
    {
        using var factory = new KestrelFactory(("preferHostingUrls", value));

        Exception error = Assert.ThrowsAny<Exception>(factory.StartServer);

        Assert.Contains("PreferHostingUrls", Describe(error), StringComparison.Ordinal);
    }

    [Fact]
    public void Urls_that_are_not_one_loopback_address_stop_the_start()
    {
        using var factory = new KestrelFactory(("Urls", "http://0.0.0.0:5099"));

        Exception error = Assert.ThrowsAny<Exception>(factory.StartServer);

        Assert.Contains("Urls", Describe(error), StringComparison.Ordinal);
    }

    // Criterion 6: the real endpoints of Kestrel as the plan names them. 127.0.0.2 is a loopback address of Windows too (all of
    // 127.0.0.0/8), so it stands for the second, home endpoint: the plan is handed straight to the endpoints, nothing in the product
    // code lets a non-private address through (the ranges are the planner's own tests).
    [Fact]
    public async Task Two_endpoints_of_a_plan_answer_over_http_and_https_gets_no_connection()
    {
        using var factory = new KestrelFactory { PlanFor = TwoLoopbackAddresses };
        factory.StartServer();
        using var client = new HttpClient();

        HttpResponseMessage first = await client.GetAsync($"http://127.0.0.1:{factory.Port}/api/sky", Ct);
        HttpResponseMessage second = await client.GetAsync($"http://127.0.0.2:{factory.Port}/api/sky", Ct);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        await Assert.ThrowsAnyAsync<HttpRequestException>(() => client.GetAsync($"https://127.0.0.2:{factory.Port}/api/sky", Ct));
    }

    // Criterion 9: a private address the PC does not have. The real Kestrel starts on 127.0.0.1 alone and the report names the setting.
    [Fact]
    public async Task A_private_address_the_PC_does_not_have_starts_the_service_on_loopback_with_a_warning()
    {
        string missing = "10.255.255.254";
        Assert.DoesNotContain(
            NetworkInterface.GetAllNetworkInterfaces().SelectMany(n => n.GetIPProperties().UnicastAddresses),
            a => a.Address.ToString() == missing);
        using var factory = new HomeFactory { HomeAddress = missing, Kestrel = true };
        factory.StartServer();
        using var client = new HttpClient();

        HttpResponseMessage response = await client.GetAsync($"http://127.0.0.1:{factory.Port}/api/sky", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Null(factory.Services.GetRequiredService<ListenPlan>().Home);
        const string Prefix = "Home network: Atlas:Network:HomeAddress";
        string warning = Assert.Single(factory.Lines, l => l.StartsWith(Prefix, StringComparison.Ordinal));
        Assert.Contains(missing, warning, StringComparison.Ordinal);
        Assert.Equal(0, factory.Adapters.ResolveCalls);
    }

    // Criterion 9, the other half: a value that is no private address stops the start of the real host builder, and says which setting.
    [Theory]
    [InlineData("0.0.0.0")]
    [InlineData("8.8.8.8")]
    [InlineData("nonsense")]
    [InlineData("192.168.50.10:5090")]
    public void A_home_address_that_is_not_empty_auto_or_private_stops_the_start_and_names_the_setting(string value)
    {
        using var factory = new HomeFactory { HomeAddress = value };

        Exception error = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("Atlas:Network:HomeAddress", Describe(error), StringComparison.Ordinal);
        Assert.Equal(0, factory.Adapters.ListCalls);
    }

    private static ListenPlan TwoLoopbackAddresses(int port)
    {
        return new ListenPlan(
            port,
            [IPAddress.Loopback, IPAddress.Parse("127.0.0.2")],
            ["localhost", "127.0.0.1", "127.0.0.2"],
            [$"http://localhost:{port}", $"http://127.0.0.1:{port}", $"http://127.0.0.2:{port}"],
            []);
    }

    // The factory wraps what the host throws; the whole chain is searched for the text.
    private static string Describe(Exception error)
    {
        List<string> messages = [];
        for (Exception? e = error; e is not null; e = e.InnerException)
        {
            messages.Add(e.Message);
        }

        return string.Join(" | ", messages);
    }
}
