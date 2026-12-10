using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// Writes an <see cref="AtlasException"/> as ProblemDetails from <see cref="ProblemTable"/> (ADR 0008). Any other exception
/// is not handled here: the framework answers it with <c>unexpected</c> and no details, and the exception goes to the log.
/// </summary>
internal sealed partial class AtlasExceptionHandler(IProblemWriter writer, ILogger<AtlasExceptionHandler> logger)
    : IExceptionHandler
{
    /// <summary>
    /// Writes the failure as ProblemDetails with the status of its code; returns false for any other exception so the framework handles it.
    /// </summary>
    /// <param name="httpContext">The request that failed.</param>
    /// <param name="exception">What was thrown.</param>
    /// <param name="cancellationToken">Cancels the write of the answer.</param>
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not AtlasException failure)
        {
            return false;
        }

        ProblemInfo info = ProblemTable.Of(failure.Code);
        LogHandled(logger, info.Type, failure.Message);
        var problem = new ProblemDetails { Status = info.Status, Title = info.Title, Type = info.Type, Detail = failure.Message };
        await writer.WriteAsync(httpContext, problem, failure, cancellationToken);
        return true;
    }

    // Information, not Warning: these are expected failures (a wrong id, an AI timeout), not faults of the service.
    [LoggerMessage(Level = LogLevel.Information, Message = "{Type}: {Detail}")]
    private static partial void LogHandled(ILogger logger, string type, string detail);
}
