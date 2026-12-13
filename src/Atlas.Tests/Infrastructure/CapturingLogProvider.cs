using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>A log provider that keeps every message in memory, for the tests that check what the service writes.</summary>
internal sealed class CapturingLogProvider : ILoggerProvider
{
    private readonly List<string> _lines = [];
    private readonly List<(LogLevel Level, string Message)> _entries = [];
    private readonly List<(LogLevel Level, Exception Exception)> _exceptions = [];

    /// <summary>The messages written so far, by any category.</summary>
    public IReadOnlyList<string> Snapshot()
    {
        lock (_lines)
        {
            return [.. _lines];
        }
    }

    /// <summary>The messages written so far with their levels.</summary>
    public IReadOnlyList<(LogLevel Level, string Message)> Entries()
    {
        lock (_lines)
        {
            return [.. _entries];
        }
    }

    /// <summary>The exceptions the messages carried, with the level of the message.</summary>
    public IReadOnlyList<(LogLevel Level, Exception Exception)> Exceptions()
    {
        lock (_lines)
        {
            return [.. _exceptions];
        }
    }

    public ILogger CreateLogger(string categoryName) => new Capturing(this);

    public void Dispose()
    {
    }

    private void Add(LogLevel level, string line, Exception? exception)
    {
        lock (_lines)
        {
            _lines.Add(line);
            _entries.Add((level, line));
            if (exception is not null)
            {
                _exceptions.Add((level, exception));
            }
        }
    }

    private sealed class Capturing(CapturingLogProvider owner) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => owner.Add(logLevel, formatter(state, exception), exception);
    }
}
