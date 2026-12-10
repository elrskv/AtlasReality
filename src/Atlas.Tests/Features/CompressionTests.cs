using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 2 of spec B002: brotli and gzip for the files and the API.</summary>
public sealed class CompressionTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/assets/app-1.js", "br")]
    [InlineData("/api/sky", "br")]
    [InlineData("/assets/app-1.js", "gzip")]
    [InlineData("/api/sky", "gzip")]
    public async Task A_client_that_accepts_it_gets_the_answer_compressed(string path, string encoding)
    {
        factory.Put("index.html", "<title>sky</title>");
        factory.Put("assets/app-1.js", new string('a', 4000));
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.AcceptEncoding.ParseAdd(encoding);

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(encoding, Assert.Single(response.Content.Headers.ContentEncoding));
    }

    [Fact]
    public async Task A_client_that_accepts_nothing_gets_it_as_it_is()
    {
        factory.Put("index.html", "<title>sky</title>");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/index.html", Ct);

        Assert.Empty(response.Content.Headers.ContentEncoding);
    }
}
