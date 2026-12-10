using System.Globalization;
using Atlas.Application.Features.Questions;
using Atlas.Infrastructure.Settings;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test, on the test database with the AI from replay files (TestSettings). Tests never reach the real AI:
/// the mode is set to Replay after environment variables, so <c>Atlas__Ai__Mode=Cli</c> in the shell cannot win; only a factory
/// that points <c>Atlas:Ai:Command</c> at a fake command in a temp folder may use Cli, and the factory refuses to start otherwise.
/// The same holds for the files the service reaches: the sky folder and the certificate folder are fresh folders under the temp
/// folder, the home address is empty (spec B002, plan: Data), and the factory refuses a certificate path outside the temp folder.
/// </summary>
public class AtlasFactory : WebApplicationFactory<Program>
{
    private readonly string _temp = Path.Combine(Path.GetTempPath(), "atlas-tests-" + Guid.NewGuid().ToString("N"));

    public AtlasFactory()
    {
        Directory.CreateDirectory(SkyFolder);
        Directory.CreateDirectory(CertFolder);
    }

    /// <summary>The sky folder of the service under test: empty, its own for every factory; tests fill it and may delete it.</summary>
    public string SkyFolder => Path.Combine(_temp, "sky");

    /// <summary>The certificate folder of the service under test; the real <c>data\cert</c> is never used.</summary>
    public string CertFolder => Path.Combine(_temp, "cert");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Test");
        // In memory, never on the product port 5090 from appsettings.json
        builder.UseTestServer();
        // The test server has no connection: say which address it was reached on (127.0.0.1 unless a test asks otherwise).
        builder.ConfigureTestServices(services => services.AddTransient<IStartupFilter, LocalAddressStartupFilter>());
        builder.ConfigureAppConfiguration(config => config
            .AddInMemoryCollection(TestSettings.Overrides)
            // The test server reports the address from appsettings.json without listening on it; keep the log quiet
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Logging:LogLevel:Default"] = "Warning" })
            .AddEnvironmentVariables()
            // After the environment: the shell cannot turn the real AI on for tests, nor change the question limit that the
            // description of the contract is compared against (ContractTests)
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Atlas:Ai:Mode"] = nameof(AiMode.Replay),
                ["Atlas:Questions:MaxLength"] = QuestionOptions.DefaultMaxLength.ToString(CultureInfo.InvariantCulture),
                // Also after the environment: a variable of the shell must not point a test at the real certificates or open a
                // home address.
                ["Atlas:Sky:Path"] = SkyFolder,
                ["Atlas:Cert:Path"] = CertFolder,
                ["Atlas:Network:HomeAddress"] = "",
            })
            .AddInMemoryCollection(Extra));
        builder.ConfigureAppConfiguration(config =>
        {
            IConfigurationRoot built = config.Build();
            // The name the service will build, after every source of settings, not only TestSettings (criterion 3)
            WorkingDatabaseGuard.Check(built["Atlas:Db:Database"] ?? "");
            RefuseRealAi(built);
            RefuseRealCertificates(built);
        });
    }

    /// <inheritdoc />
    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            DeleteTemp();
        }
    }

    /// <inheritdoc />
    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        DeleteTemp();
        GC.SuppressFinalize(this);
    }

    private void DeleteTemp()
    {
        if (Directory.Exists(_temp))
        {
            Directory.Delete(_temp, recursive: true);
        }
    }

    // The certificate folder of the service holds the key of the root the phone trusts: a test must never read or write it.
    private static void RefuseRealCertificates(IConfiguration configuration)
    {
        string? path = configuration["Atlas:Cert:Path"];
        string temp = Path.GetFullPath(Path.GetTempPath());
        bool inTemp = !string.IsNullOrWhiteSpace(path)
            && Path.GetFullPath(path, TestSettings.ServiceContentRoot).StartsWith(temp, StringComparison.OrdinalIgnoreCase);
        if (!inTemp)
        {
            throw new InvalidOperationException(
                $"Tests must not touch the real certificates: Atlas:Cert:Path ('{path}') is not inside the temp folder {temp}.");
        }

        string? home = configuration["Atlas:Network:HomeAddress"];
        if (!string.IsNullOrEmpty(home))
        {
            throw new InvalidOperationException($"Tests must not open a home address: Atlas:Network:HomeAddress is '{home}'.");
        }
    }

    /// <summary>Settings a derived factory adds on top of everything.</summary>
    protected virtual IReadOnlyDictionary<string, string?> Extra => new Dictionary<string, string?>();

    private static void RefuseRealAi(IConfiguration configuration)
    {
        string? mode = configuration["Atlas:Ai:Mode"];
        if (!string.Equals(mode, nameof(AiMode.Cli), StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        string? command = configuration["Atlas:Ai:Command"];
        string temp = Path.GetFullPath(Path.GetTempPath());
        if (string.IsNullOrWhiteSpace(command) || !Path.GetFullPath(command).StartsWith(temp, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"Tests must not call the real AI: Atlas:Ai:Mode is Cli and Atlas:Ai:Command ('{command}') is not inside the temp " +
                    $"folder {temp}.");
        }
    }
}
