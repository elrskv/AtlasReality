using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>The service under test whose log lines are kept in memory, for the check of what it writes at start (spec B002, T10).</summary>
public sealed class LogCapturingFactory(bool forceDry = false) : AtlasFactory
{
    private readonly CapturingLogProvider _provider = new();

    /// <summary>The messages written so far, by any category.</summary>
    public IReadOnlyList<string> Lines => _provider.Snapshot();

    protected override IReadOnlyDictionary<string, string?> Extra
    {
        get
        {
            return new Dictionary<string, string?>
            {
                // The factory keeps the log at Warning; the report of the start is Information.
                ["Logging:LogLevel:Atlas.Api.Platform.Network.StartupReport"] = "Information",
                ["Atlas:ForceDry"] = forceDry ? "true" : "false",
            };
        }
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureLogging(logging => logging.AddProvider(_provider));
    }
}
