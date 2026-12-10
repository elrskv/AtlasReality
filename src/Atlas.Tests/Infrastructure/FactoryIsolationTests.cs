using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test touches only fresh folders of the temp folder and no home address, whatever the shell sets (spec B002,
/// plan: Data); that includes the folder of <c>home-router.txt</c>.
/// </summary>
public sealed class FactoryIsolationTests
{
    [Fact]
    public void The_service_under_test_uses_the_temp_folder_for_the_sky_and_has_no_home_address()
    {
        using var factory = new AtlasFactory();

        IConfiguration configuration = factory.Services.GetRequiredService<IConfiguration>();

        string temp = Path.GetFullPath(Path.GetTempPath());
        Assert.StartsWith(temp, Path.GetFullPath(configuration["Atlas:Sky:Path"]!), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(factory.SkyFolder, configuration["Atlas:Sky:Path"]);
        Assert.Equal("", configuration["Atlas:Network:HomeAddress"]);
        Assert.StartsWith(temp, Path.GetFullPath(configuration["Atlas:Network:Path"]!), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(factory.NetworkFolder, configuration["Atlas:Network:Path"]);
    }

    [Fact]
    public void The_environment_cannot_point_a_test_at_the_real_sky_or_open_a_home_address()
    {
        var before = new Dictionary<string, string?>
        {
            ["Atlas__Network__HomeAddress"] = Environment.GetEnvironmentVariable("Atlas__Network__HomeAddress"),
            ["Atlas__Sky__Path"] = Environment.GetEnvironmentVariable("Atlas__Sky__Path"),
            ["Atlas__Network__Path"] = Environment.GetEnvironmentVariable("Atlas__Network__Path"),
        };
        Environment.SetEnvironmentVariable("Atlas__Network__Path", RealNetworkFolder);
        Environment.SetEnvironmentVariable("Atlas__Network__HomeAddress", "auto");
        Environment.SetEnvironmentVariable("Atlas__Sky__Path", Path.Combine(TestSettings.ServiceContentRoot, "..", "sky", "dist"));
        try
        {
            using var factory = new AtlasFactory();

            IConfiguration configuration = factory.Services.GetRequiredService<IConfiguration>();

            Assert.Equal("", configuration["Atlas:Network:HomeAddress"]);
            Assert.Equal(factory.SkyFolder, configuration["Atlas:Sky:Path"]);
            Assert.Equal(factory.NetworkFolder, configuration["Atlas:Network:Path"]);
        }
        finally
        {
            foreach ((string name, string? value) in before)
            {
                Environment.SetEnvironmentVariable(name, value);
            }
        }
    }

    [Fact]
    public void The_factory_refuses_a_home_address()
    {
        using var factory = new HomeAddressFactory();

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("home address", failure.ToString(), StringComparison.Ordinal);
    }

    // The path the real service reads: data\network of the repository. A test must never be pointed at it.
    private static string RealNetworkFolder => Path.GetFullPath("../../data/network", TestSettings.ServiceContentRoot);

    [Fact]
    public void The_factory_refuses_the_real_network_folder_and_names_the_setting()
    {
        using var factory = new RealNetworkFolderFactory();

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("Atlas:Network:Path", failure.ToString(), StringComparison.Ordinal);
    }

    private sealed class RealNetworkFolderFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra { get; } =
            new Dictionary<string, string?> { ["Atlas:Network:Path"] = RealNetworkFolder };
    }

    private sealed class HomeAddressFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra { get; } =
            new Dictionary<string, string?> { ["Atlas:Network:HomeAddress"] = "auto" };
    }
}
