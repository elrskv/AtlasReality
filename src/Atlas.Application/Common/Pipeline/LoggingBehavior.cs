using System.Diagnostics;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>Logs every request with its duration.</summary>
internal sealed partial class LoggingBehavior<TRequest, TResponse>(ILogger<LoggingBehavior<TRequest, TResponse>> logger)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    /// <summary>
    /// The scenario folder of the request (<c>...Features.Questions.AskQuestion</c>): every folder names its types
    /// <c>Command</c> or <c>Query</c>, so the type name alone says nothing.
    /// </summary>
    private static readonly string Scenario = ScenarioName.Of(typeof(TRequest)) ?? typeof(TRequest).Name;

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

    [LoggerMessage(Level = LogLevel.Information, Message = "{Scenario} handled in {ElapsedMs:F0} ms")]
    private static partial void LogHandled(ILogger logger, string scenario, double elapsedMs);
}
