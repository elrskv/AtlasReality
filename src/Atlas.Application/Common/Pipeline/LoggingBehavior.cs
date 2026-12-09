using System.Diagnostics;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>Logs every request with its duration.</summary>
internal sealed partial class LoggingBehavior<TRequest, TResponse>(ILogger<LoggingBehavior<TRequest, TResponse>> logger)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    /// <summary>The scenario is the last segment of the namespace (<c>...Features.Questions.AskQuestion</c>): every folder names its types <c>Command</c> or <c>Query</c>.</summary>
    private static readonly string Scenario = typeof(TRequest).Namespace?.Split('.')[^1] ?? typeof(TRequest).Name;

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
                LogHandled(logger, Scenario, elapsedMs);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "{Request} handled in {ElapsedMs:F0} ms")]
    private static partial void LogHandled(ILogger logger, string request, double elapsedMs);
}
