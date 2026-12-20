using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Diagnostics;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// Writes an <see cref="AtlasException"/> as ProblemDetails from <see cref="ProblemTable"/> (ADR 0008). Any other exception
/// is written as <c>unexpected</c> with no details (or as the answer of its <see cref="BadHttpRequestException"/> status), for any
/// <c>Accept</c>; the exception goes to the log.
/// </summary>
internal sealed partial class AtlasExceptionHandler(IProblemWriter writer, ILogger<AtlasExceptionHandler> logger)
    : IExceptionHandler
{
    /// <summary>
    /// Writes the failure as ProblemDetails with the status of its code, any other exception as <c>unexpected</c>. Always returns true.
    /// </summary>
    /// <param name="httpContext">The request that failed.</param>
    /// <param name="exception">What was thrown.</param>
    /// <param name="cancellationToken">Cancels the write of the answer.</param>
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not AtlasException failure)
        {
            // Every exception is answered here, not left to the framework: without a JSON writer for the Accept header the
            // framework's own answer would be an empty 500 (see ProblemWriter). ProblemTable.Describe makes it "unexpected" (or keeps
            // the status of a BadHttpRequestException).
            int status = StatusCodes.Status500InternalServerError;
            if (exception is BadHttpRequestException bad)
            {
                status = bad.StatusCode;
                LogBadRequest(logger, bad.StatusCode, bad.Message);
            }
            else if (ProblemTable.IsUnknownBodyCharset(exception))
            {
                status = StatusCodes.Status400BadRequest;
                LogBadRequest(logger, status, exception.Message);
            }
            else
            {
                // The exception middleware of the framework does not log an exception that a handler took, so it is logged here: once.
                LogUnexpected(logger, exception);
            }

            (ProblemInfo other, Message otherDetail) = ProblemTable.Describe(status, exception);
            await writer.WriteAsync(httpContext, other, otherDetail, exception, cancellationToken);
            return true;
        }

        ProblemInfo info = ProblemTable.Of(failure.Code);
        LogHandled(logger, info.Type, failure.Message);
        await writer.WriteAsync(httpContext, info, failure.Detail, failure, cancellationToken);
        return true;
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "An unexpected exception while executing the request.")]
    private static partial void LogUnexpected(ILogger logger, Exception exception);

    // The framework could not read the request: the fault is the client's.
    [LoggerMessage(Level = LogLevel.Information, Message = "Bad request, status {Status}: {Detail}")]
    private static partial void LogBadRequest(ILogger logger, int status, string detail);

    // Information, not Warning: these are expected failures (a wrong id, an AI timeout), not faults of the service.
    [LoggerMessage(Level = LogLevel.Information, Message = "{Type}: {Detail}")]
    private static partial void LogHandled(ILogger logger, string type, string detail);
}
