using System.Net;
using System.Text.Json;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criteria 2-4 of spec B002 for a built sky: the page, the files, the cache, what is never given out.</summary>
public sealed class SkyFilesTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private const string Page = "<!doctype html><title>sky</title>";
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_page_is_served_at_the_root_and_at_index_html_and_asked_again_every_time()
    {
        factory.Put("index.html", Page);
        using HttpClient client = factory.CreateClient();

        foreach (string path in new[] { "/", "/index.html" })
        {
            HttpResponseMessage response = await client.GetAsync(path, Ct);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
            Assert.Equal("no-cache", response.Headers.CacheControl?.ToString());
            Assert.Equal(Page, await response.Content.ReadAsStringAsync(Ct));
        }
    }

    [Fact]
    public async Task A_file_of_assets_lives_a_year_and_is_immutable()
    {
        factory.Put("index.html", Page);
        factory.Put("assets/app-1a2b3c.js", "export {};");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/assets/app-1a2b3c.js", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/javascript", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("public, max-age=31536000, immutable", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task A_file_outside_assets_is_asked_again_every_time_and_has_its_type()
    {
        factory.Put("index.html", Page);
        factory.Put("models/ship.json", "{}");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/models/ship.json", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("no-cache", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task An_unknown_path_is_a_404_with_the_body_of_not_found()
    {
        factory.Put("index.html", Page);
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/no/such/page", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal("not-found", body.RootElement.GetProperty("type").GetString());
    }

    [Theory]
    [InlineData("atlas-ca.pfx")]
    [InlineData("home-router.txt")]
    [InlineData("secret.key")]
    [InlineData("notes.txt")]
    public async Task A_file_of_a_type_the_sky_does_not_have_is_never_given_out(string name)
    {
        factory.Put("index.html", Page);
        factory.Put(name, "not for anyone");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/" + name, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task An_extension_is_known_in_any_case()
    {
        factory.Put("index.html", Page);
        factory.Put("Logo.PNG", "png");
        factory.Put("Page.HTML", Page);
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage logo = await client.GetAsync("/Logo.PNG", Ct);
        HttpResponseMessage page = await client.GetAsync("/Page.HTML", Ct);

        Assert.Equal(HttpStatusCode.OK, logo.StatusCode);
        Assert.Equal("image/png", logo.Content.Headers.ContentType?.MediaType);
        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
        Assert.Equal("text/html", page.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("/..%2foutside.json")]
    [InlineData("/..%2f..%2fappsettings.json")]
    [InlineData("/assets/..%5c..%5coutside.json")]
    [InlineData("/assets/..%2f..%2foutside.json")]
    [InlineData("/%2e%2e/outside.json")]
    [InlineData("/%2e%2e%2foutside.json")]
    [InlineData("/..%5coutside.json")]
    [InlineData("/assets/..%5c..%5c..%5cAtlas.Api.dll")]
    public async Task A_path_that_leaves_the_sky_folder_gives_nothing(string path)
    {
        factory.Put("index.html", Page);
        factory.Put("assets/app.js", "export {};");
        // A file one level above the sky folder: what a traversal would reach.
        File.WriteAllText(Path.Combine(Path.GetDirectoryName(factory.SkyFolder)!, "outside.json"), "{\"marker\":\"outside-the-sky\"}");
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync(path, Ct);

        Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
        string body = await response.Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain("outside-the-sky", body, StringComparison.Ordinal);
        Assert.DoesNotContain("\"Urls\"", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_link_to_a_file_outside_the_folder_is_not_given_out()
    {
        factory.Put("index.html", Page);
        File.WriteAllText(Path.Combine(factory.OutsideFolder, "outside.js"), "secret");
        if (!SkyFolderTools.TryLinkFile(Path.Combine(factory.SkyFolder, "x.js"), Path.Combine(factory.OutsideFolder, "outside.js")))
        {
            Assert.Skip("This account may not create symbolic links to files (Windows needs a privilege or developer mode).");
        }

        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.GetAsync("/x.js", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task A_folder_link_to_a_folder_outside_the_sky_is_not_given_out()
    {
        factory.Put("index.html", Page);
        File.WriteAllText(Path.Combine(factory.OutsideFolder, "inside.js"), "secret");
        string link = Path.Combine(factory.SkyFolder, "vault");
        if (!SkyFolderTools.TryLinkFolder(link, factory.OutsideFolder))
        {
            Assert.Skip("Neither a junction nor a symbolic link to a folder could be created by this account.");
        }

        try
        {
            using HttpClient client = factory.CreateClient();

            HttpResponseMessage response = await client.GetAsync("/vault/inside.js", Ct);

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        finally
        {
            // Removes the link only, not what it points at.
            Directory.Delete(link);
        }
    }
}
