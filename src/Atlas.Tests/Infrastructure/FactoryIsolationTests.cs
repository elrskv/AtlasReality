using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test touches only fresh folders of the temp folder and no home address, whatever the shell sets (spec B002,
/// plan: Data). The certificate folder holds the key of the root the author's phone trusts.
/// </summary>
public sealed class FactoryIsolationTests
{
    [Fact]
    public void The_service_under_test_uses_the_temp_folder_for_certificates_and_has_no_home_address()
    {
        using var factory = new AtlasFactory();

        IConfiguration configuration = factory.Services.GetRequiredService<IConfiguration>();

        string temp = Path.GetFullPath(Path.GetTempPath());
        Assert.StartsWith(temp, Path.GetFullPath(configuration["Atlas:Cert:Path"]!), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(factory.CertFolder, configuration["Atlas:Cert:Path"]);
        Assert.Equal(factory.SkyFolder, configuration["Atlas:Sky:Path"]);
        Assert.Equal("", configuration["Atlas:Network:HomeAddress"]);
    }

    [Fact]
    public void The_environment_cannot_point_a_test_at_the_real_certificates_or_open_a_home_address()
    {
        var before = new Dictionary<string, string?>
        {
            ["Atlas__Cert__Path"] = Environment.GetEnvironmentVariable("Atlas__Cert__Path"),
            ["Atlas__Network__HomeAddress"] = Environment.GetEnvironmentVariable("Atlas__Network__HomeAddress"),
            ["Atlas__Sky__Path"] = Environment.GetEnvironmentVariable("Atlas__Sky__Path"),
        };
        Environment.SetEnvironmentVariable("Atlas__Cert__Path", Path.Combine(TestSettings.ServiceContentRoot, "..", "..", "data", "cert"));
        Environment.SetEnvironmentVariable("Atlas__Network__HomeAddress", "auto");
        Environment.SetEnvironmentVariable("Atlas__Sky__Path", Path.Combine(TestSettings.ServiceContentRoot, "..", "sky", "dist"));
        try
        {
            using var factory = new AtlasFactory();

            IConfiguration configuration = factory.Services.GetRequiredService<IConfiguration>();

            Assert.Equal(factory.CertFolder, configuration["Atlas:Cert:Path"]);
            Assert.Equal("", configuration["Atlas:Network:HomeAddress"]);
            Assert.Equal(factory.SkyFolder, configuration["Atlas:Sky:Path"]);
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
    public void The_factory_refuses_a_certificate_path_outside_the_temp_folder()
    {
        using var factory = new RealCertificatesFactory();

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("real certificates", failure.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void The_factory_refuses_a_home_address()
    {
        using var factory = new HomeAddressFactory();

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("home address", failure.ToString(), StringComparison.Ordinal);
    }

    private sealed class RealCertificatesFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra
        {
            get
            {
                string real = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, "..", "..", "data", "cert"));
                return new Dictionary<string, string?> { ["Atlas:Cert:Path"] = real };
            }
        }
    }

    private sealed class HomeAddressFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra { get; } =
            new Dictionary<string, string?> { ["Atlas:Network:HomeAddress"] = "auto" };
    }
}
