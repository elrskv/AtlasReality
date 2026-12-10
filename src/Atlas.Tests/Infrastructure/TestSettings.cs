using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Configuration;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Settings the tests run with: the service's appsettings.json, then the test database, then environment
/// variables. The service under test gets the same overrides, so the guard checks what the service would use.
/// </summary>
internal static class TestSettings
{
    /// <summary>The database every test uses unless the environment names another (spec B001, clarification 15).</summary>
    public const string TestDatabase = "atlas_test";

    public static string ServiceContentRoot { get; } = FindServiceContentRoot();

    /// <summary>Answers of the AI recorded for the tests (plan B001, the AI).</summary>
    public static string ReplayDir { get; } = Path.GetFullPath(Path.Combine(ServiceContentRoot, "..", "Atlas.Tests", "replay"));

    public static IReadOnlyDictionary<string, string?> Overrides { get; } = new Dictionary<string, string?>
    {
        ["Atlas:Db:Database"] = TestDatabase,
        ["Atlas:ForceDry"] = "false",
        ["Atlas:Ai:Mode"] = nameof(AiMode.Replay),
        ["Atlas:Ai:ReplayDir"] = ReplayDir,
    };

    public static IConfiguration Build()
    {
        return new ConfigurationBuilder()
            .AddJsonFile(Path.Combine(ServiceContentRoot, "appsettings.json"), optional: false)
            .AddInMemoryCollection(Overrides)
            .AddEnvironmentVariables()
            .Build();
    }

    public static DbOptions Db(IConfiguration configuration)
    {
        return configuration.GetSection($"{AtlasOptions.Section}:Db").Get<DbOptions>()
            ?? throw new InvalidOperationException("no Atlas:Db settings");
    }

    private static string FindServiceContentRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            // Beside the tests (src), or one folder down: a build with --artifacts-path outside src (data/...) ends at the repo root.
            foreach (string candidate in new[] { Path.Combine(dir.FullName, "Atlas.Api"), Path.Combine(dir.FullName, "src", "Atlas.Api") })
            {
                if (File.Exists(Path.Combine(candidate, "Atlas.Api.csproj")))
                {
                    return candidate;
                }
            }
        }
        throw new InvalidOperationException("cannot find src/Atlas.Api above " + AppContext.BaseDirectory);
    }
}
