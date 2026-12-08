using System.Diagnostics;
using MediatR;

namespace Atlas.Service.Platform;

/// <summary>Logs every request with its duration.</summary>
internal sealed partial class LoggingBehavior<TRequest, TResponse>(ILogger<LoggingBehavior<TRequest, TResponse>> logger)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        var started = Stopwatch.GetTimestamp();
        try
        {
            return await next(cancellationToken);
        }
        finally
        {
            if (logger.IsEnabled(LogLevel.Information))
            {
                var elapsedMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
                LogHandled(logger, typeof(TRequest).Name, elapsedMs);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "{Request} handled in {ElapsedMs:F0} ms")]
    private static partial void LogHandled(ILogger logger, string request, double elapsedMs);
}

/// <summary>
/// Dry run of a command: whatever it wrote is rolled back after the handler returns.
/// The write transaction is opened by <see cref="DryRunInterceptor"/> right before the first write,
/// so it is never held while the AI answers (backend standard, section 7).
/// </summary>
internal sealed class DryRunBehavior<TRequest, TResponse>(WriteMode mode, IEnumerable<IDryRunScope> scopes)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (request is not ICommandBase || !mode.IsDry)
            return await next(cancellationToken);
        try
        {
            return await next(cancellationToken);
        }
        finally
        {
            foreach (var scope in scopes)
                await scope.RollBackAsync(CancellationToken.None);
        }
    }
}

/// <summary>Something that holds a write transaction which a dry run must roll back: the write DbContext.</summary>
internal interface IDryRunScope
{
    Task RollBackAsync(CancellationToken ct);
}

/// <summary>Whether this request may write. Set from <c>dry=true</c> or forced by the setting <c>Atlas:ForceDry</c> (section 55).</summary>
public sealed class WriteMode
{
    public bool IsDry { get; set; }
}
