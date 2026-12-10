using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 4 of spec B002: the sky is not built (yet). Every test has its own factory, so its own sky folder.</summary>
public sealed class SkyMissingTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task An_empty_folder_answers_503_for_the_page_and_the_api_goes_on()
    {
        using var factory = new AtlasFactory();
        using HttpClient client = factory.CreateClient();

        foreach (string path in new[] { "/", "/index.html" })
        {
            HttpResponseMessage response = await client.GetAsync(path, Ct);

            await AssertMissingAsync(response);
        }

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sky", Ct)).StatusCode);
    }

    // The language of the request is Russian whatever the client asks for (ADR 0009: the providers are cleared).
    [Fact]
    public async Task The_text_is_the_same_for_any_Accept_Language()
    {
        using var factory = new AtlasFactory();
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/");
        request.Headers.AcceptLanguage.ParseAdd("en");

        await AssertMissingAsync(await client.SendAsync(request, Ct));
    }

    [Fact]
    public async Task Head_of_the_page_is_503_without_a_body()
    {
        using var factory = new AtlasFactory();
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Head, "/");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        Assert.Equal("", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Assets_without_the_page_are_not_given_out()
    {
        using var factory = new AtlasFactory();
        factory.Put("assets/app-1.js", "export {};");
        using HttpClient client = factory.CreateClient();

        await AssertMissingAsync(await client.GetAsync("/", Ct));
        HttpResponseMessage asset = await client.GetAsync("/assets/app-1.js", Ct);

        Assert.Equal(HttpStatusCode.NotFound, asset.StatusCode);
        Assert.Null(asset.Headers.CacheControl);
    }

    [Fact]
    public async Task The_page_and_the_files_appear_without_a_new_factory()
    {
        using var factory = new AtlasFactory();
        using HttpClient client = factory.CreateClient();
        await AssertMissingAsync(await client.GetAsync("/", Ct));

        factory.Put("index.html", "<title>sky</title>");
        factory.Put("assets/app-1.js", "export {};");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/index.html", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/assets/app-1.js", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sky", Ct)).StatusCode);
    }

    [Fact]
    public async Task A_folder_that_does_not_exist_yet_is_the_same_and_may_appear_later()
    {
        using var factory = new AtlasFactory();
        Directory.Delete(factory.SkyFolder);
        using HttpClient client = factory.CreateClient();
        await AssertMissingAsync(await client.GetAsync("/", Ct));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sky", Ct)).StatusCode);

        factory.Put("index.html", "<title>sky</title>");

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/", Ct)).StatusCode);
    }

    private static async Task AssertMissingAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("text/plain; charset=utf-8", response.Content.Headers.ContentType?.ToString());
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        Assert.Equal("Небо не собрано: выполните npm run build в src/sky", await response.Content.ReadAsStringAsync(Ct));
    }
}
