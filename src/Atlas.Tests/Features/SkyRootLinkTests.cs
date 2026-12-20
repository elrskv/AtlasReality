using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>The sky folder itself is a link (a junction as <c>dist</c>, or a rebuild that swaps it): nothing is given out of it.</summary>
public sealed class SkyRootLinkTests
{
    private const string Page = "<!doctype html><title>outside</title>";
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_sky_folder_that_is_a_link_at_the_start_gives_out_nothing()
    {
        using var factory = new AtlasFactory();
        File.WriteAllText(Path.Combine(factory.OutsideFolder, "index.html"), Page);
        Directory.Delete(factory.SkyFolder);
        LinkSkyFolder(factory);
        try
        {
            using HttpClient client = factory.CreateClient();

            foreach (string path in new[] { "/", "/index.html" })
            {
                HttpResponseMessage response = await client.GetAsync(path, Ct);

                Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
                Assert.DoesNotContain("outside", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
            }
        }
        finally
        {
            Directory.Delete(factory.SkyFolder);
        }
    }

    [Fact]
    public async Task A_sky_folder_replaced_by_a_link_while_the_service_runs_gives_out_nothing_afterwards()
    {
        using var factory = new AtlasFactory();
        factory.Put("index.html", "<!doctype html><title>sky</title>");
        File.WriteAllText(Path.Combine(factory.OutsideFolder, "index.html"), Page);
        using HttpClient client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/index.html", Ct)).StatusCode);

        Directory.Delete(factory.SkyFolder, recursive: true);
        LinkSkyFolder(factory);
        try
        {
            HttpResponseMessage response = await client.GetAsync("/index.html", Ct);

            Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
            Assert.DoesNotContain("outside", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        }
        finally
        {
            Directory.Delete(factory.SkyFolder);
        }
    }

    private static void LinkSkyFolder(AtlasFactory factory)
    {
        if (!SkyFolderTools.TryLinkFolder(factory.SkyFolder, factory.OutsideFolder))
        {
            Assert.Skip("Neither a junction nor a symbolic link to a folder could be created by this account.");
        }
    }
}
