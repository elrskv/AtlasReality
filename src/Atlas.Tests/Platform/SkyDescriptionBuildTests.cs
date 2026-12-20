using Atlas.Api.Platform.Sky;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Platform;

/// <summary>
/// The build of the OpenAPI description starts the host and its pipeline but serves nothing, so the sky settings are neither validated
/// nor resolved there (spec B002, T12). The real build is the tool <c>GetDocument.Insider</c>; here its mode is passed in.
/// </summary>
public sealed class SkyDescriptionBuildTests
{
    private static readonly Dictionary<string, string?> BadPath = new() { ["Atlas:Sky:Path"] = "bad\0path" };

    [Fact]
    public async Task A_bad_sky_path_does_not_stop_the_host_of_the_description_build()
    {
        using IHost host = Host(descriptionBuild: true);

        await host.StartAsync(TestContext.Current.CancellationToken);
        await host.StopAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task A_bad_sky_path_stops_the_host_that_serves()
    {
        using IHost host = Host(descriptionBuild: false);

        await Assert.ThrowsAnyAsync<Exception>(() => host.StartAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public void The_pipeline_of_the_description_build_does_not_resolve_the_sky_files()
    {
        using ServiceProvider services = new ServiceCollection().BuildServiceProvider();

        new ApplicationBuilder(services).UseAtlasSky(descriptionBuild: true);
    }

    private static IHost Host(bool descriptionBuild)
    {
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(BadPath).Build();
        return new HostBuilder()
            .ConfigureServices(services => services.AddAtlasSky(configuration, descriptionBuild))
            .Build();
    }
}
