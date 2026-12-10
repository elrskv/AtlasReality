using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>The service under test whose log lines are kept in memory, for the check of what it writes at start (spec B002, T10).</summary>
public sealed class LogCapturingFactory(bool forceDry = false) : AtlasFactory
{
    private readonly CapturingProvider _provider = new();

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

    private sealed class CapturingProvider : ILoggerProvider
    {
        private readonly List<string> _lines = [];

        public IReadOnlyList<string> Snapshot()
        {
            lock (_lines)
            {
                return [.. _lines];
            }
        }

        public ILogger CreateLogger(string categoryName) => new Capturing(this);

        public void Dispose()
        {
        }

        private void Add(string line)
        {
            lock (_lines)
            {
                _lines.Add(line);
            }
        }

        private sealed class Capturing(CapturingProvider owner) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(
                LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
                => owner.Add(formatter(state, exception));
        }
    }
}
