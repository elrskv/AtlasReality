using System.Net;
using Atlas.Tests.Infrastructure;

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
