using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 2 of spec B002: <c>X-Content-Type-Options: nosniff</c> on every answer.</summary>
public sealed class NosniffTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/index.html", HttpStatusCode.OK)]
    [InlineData("/api/sky", HttpStatusCode.OK)]
    [InlineData("/no/such/page", HttpStatusCode.NotFound)]
    [InlineData("/api/knowledge/999999999", HttpStatusCode.NotFound)]
    public async Task Every_answer_has_nosniff(string path, HttpStatusCode status)
    {
        factory.Put("index.html", "<title>sky</title>");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync(path, Ct);

        Assert.Equal(status, response.StatusCode);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task The_page_that_is_not_built_has_nosniff_too()
    {
        using var empty = new AtlasFactory();
        using HttpClient client = empty.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/", Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }
}
