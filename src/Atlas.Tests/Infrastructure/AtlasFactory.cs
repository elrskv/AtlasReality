using System.Globalization;
using Atlas.Api.Platform.Background;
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
/// The same holds for the files the service reaches: the sky folder is a fresh folder under the temp folder and the home address
/// is empty; the folder of <c>home-router.txt</c> (<c>Atlas:Network:Path</c>) is a folder of the temp folder too, and the factory refuses
/// to start with a path anywhere else, so a test never reads or writes the real <c>data\network</c> (spec B002, plan: Data).
/// </summary>
public class AtlasFactory : WebApplicationFactory<Program>
{
    private readonly string _temp = Path.Combine(Path.GetTempPath(), "atlas-tests-" + Guid.NewGuid().ToString("N"));

    public AtlasFactory()
    {
        Directory.CreateDirectory(SkyFolder);
        Directory.CreateDirectory(OutsideFolder);
        Directory.CreateDirectory(NetworkFolder);
    }

    /// <summary>The sky folder of the service under test: empty, its own for every factory; tests fill it and may delete it.</summary>
    public string SkyFolder => Path.Combine(_temp, "sky");

    /// <summary>A folder beside the sky folder that the service does not use: what a link out of the sky folder would point at.</summary>
    public string OutsideFolder => Path.Combine(_temp, "outside");

    /// <summary>The folder of <c>home-router.txt</c> of the service under test: its own, in the temp folder.</summary>
    public string NetworkFolder => Path.Combine(_temp, "network");

    /// <summary>
    /// True for a factory that opens a home address on purpose (<c>HomeFactory</c>); it must then put its own adapters and file
    /// of the router in place of the real ones. Every other factory refuses a home address.
    /// </summary>
    protected virtual bool OpensHomeAddress => false;

    /// <summary>
    /// True when the background service of the checks runs in this service, as it does in the product. Only the card factories that
    /// test the checks ask for it: elsewhere the first scan of the cards would change the states a test reads.
    /// </summary>
    protected virtual bool RunsWorker => false;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Test");
        // In memory, never on the product port 5090 from appsettings.json
        builder.UseTestServer();
        // The test server has no connection: say which address it was reached on (127.0.0.1 unless a test asks otherwise).
        builder.ConfigureTestServices(services =>
        {
            services.AddTransient<IStartupFilter, LocalAddressStartupFilter>();
            if (!RunsWorker)
            {
                services.Remove(services.Single(d => d.ImplementationType == typeof(VerificationWorker)));
            }
        });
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
                // Also after the environment: a variable of the shell must not open a home address or point a test at the real sky.
                ["Atlas:Sky:Path"] = SkyFolder,
                ["Atlas:Network:HomeAddress"] = "",
                ["Atlas:Network:Path"] = NetworkFolder,
            })
            .AddInMemoryCollection(Extra));
        builder.ConfigureAppConfiguration(config =>
        {
            IConfigurationRoot built = config.Build();
            // The name the service will build, after every source of settings, not only TestSettings (criterion 3)
            WorkingDatabaseGuard.Check(built["Atlas:Db:Database"] ?? "");
            // Not only the name: the server too. The fixture verified the copy marker on one server and port (article 25).
            WorkingDatabaseGuard.CheckTarget(TestSettings.Db(TestSettings.Build()), TestSettings.Db(built));
            RefuseRealAi(built);
            RefuseHomeAddress(built);
            RefuseRealNetworkFolder(built);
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

    // A test must never open a home address on the author's network.
    private void RefuseHomeAddress(IConfiguration configuration)
    {
        string? home = configuration["Atlas:Network:HomeAddress"];
        if (!string.IsNullOrEmpty(home) && !OpensHomeAddress)
        {
            throw new InvalidOperationException($"Tests must not open a home address: Atlas:Network:HomeAddress is '{home}'.");
        }
    }

    // The folder of home-router.txt of a test is in the temp folder: the real data\network is never read or written by a test.
    private static void RefuseRealNetworkFolder(IConfiguration configuration)
    {
        string? path = configuration["Atlas:Network:Path"];
        string temp = Path.GetFullPath(Path.GetTempPath());
        if (string.IsNullOrWhiteSpace(path) || !Path.GetFullPath(path).StartsWith(temp, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"Tests must not use the real network folder: Atlas:Network:Path ('{path}') is not inside the temp folder {temp}.");
        }
    }

    /// <summary>Settings a derived factory adds on top of everything.</summary>
    protected virtual IReadOnlyDictionary<string, string?> Extra => new Dictionary<string, string?>();

    private static void RefuseRealAi(IConfiguration configuration)
    {
        // The value as the binder of the service reads it: a name in any case or a number ("0" is Cli); not set is the default, Cli.
        string? mode = configuration["Atlas:Ai:Mode"];
        AiMode bound = AiMode.Cli;
        if (!string.IsNullOrWhiteSpace(mode) && (!Enum.TryParse(mode, ignoreCase: true, out bound) || !Enum.IsDefined(bound)))
        {
            throw new InvalidOperationException($"Tests must not call the real AI: Atlas:Ai:Mode ('{mode}') is not a known mode.");
        }

        if (bound != AiMode.Cli)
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
