using System.Diagnostics;
using MediatR;
using Microsoft.Extensions.Logging;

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

    /// <summary>Times the rest of the pipeline and logs the scenario name with the duration, also when the request fails.</summary>
    /// <param name="request">The command or query being handled.</param>
    /// <param name="next">The rest of the pipeline and the handler.</param>
    /// <param name="cancellationToken">Cancels the handler.</param>
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        long started = Stopwatch.GetTimestamp();
        try
        {
            return await next(cancellationToken);
        }
        // In finally: a refused input (ValidationBehavior throws inside this one) is logged with its duration too.
        finally
        {
            // The check saves the elapsed-time calculation when Information is off.
            if (logger.IsEnabled(LogLevel.Information))
            {
                double elapsedMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
                LogHandled(logger, Scenario, elapsedMs);
            }
        }
    }

    // Source-generated logging: a fixed template with named parameters, no string interpolation (standard backend, section 11).
    [LoggerMessage(Level = LogLevel.Information, Message = "{Scenario} handled in {ElapsedMs:F0} ms")]
    private static partial void LogHandled(ILogger logger, string scenario, double elapsedMs);
}
