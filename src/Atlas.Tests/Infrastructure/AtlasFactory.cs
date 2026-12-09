using System.Globalization;
using Atlas.Application.Features.Questions;
using Atlas.Infrastructure.Settings;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service under test, on the test database with the AI from replay files (TestSettings). Tests never reach the real AI:
/// the mode is set to Replay after environment variables, so <c>Atlas__Ai__Mode=Cli</c> in the shell cannot win; only a factory
/// that points <c>Atlas:Ai:Command</c> at a fake command in a temp folder may use Cli, and the factory refuses to start otherwise.
/// </summary>
public class AtlasFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Test");
        // In memory, never on the product port 5090 from appsettings.json
        builder.UseTestServer();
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
            })
            .AddInMemoryCollection(Extra));
        builder.ConfigureAppConfiguration(config => RefuseRealAi(config.Build()));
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
