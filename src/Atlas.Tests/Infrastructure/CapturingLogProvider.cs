using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>A log provider that keeps every message in memory, for the tests that check what the service writes.</summary>
internal sealed class CapturingLogProvider : ILoggerProvider
{
    private readonly List<string> _lines = [];

    /// <summary>The messages written so far, by any category.</summary>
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

    private sealed class Capturing(CapturingLogProvider owner) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => owner.Add(formatter(state, exception));
    }
}
