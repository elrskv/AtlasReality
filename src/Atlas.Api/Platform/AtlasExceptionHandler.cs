using System.Diagnostics;
using System.Text.Json;
using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace Atlas.Api.Platform;

/// <summary>
/// Writes an <see cref="AtlasException"/> as ProblemDetails from <see cref="ProblemTable"/> (ADR 0008). Any other exception
/// is not handled here: the framework answers it with <c>unexpected</c> and no details, and the exception goes to the log.
/// </summary>
internal sealed partial class AtlasExceptionHandler(IProblemDetailsService problems, ILogger<AtlasExceptionHandler> logger)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not AtlasException failure)
        {
            return false;
        }

        var info = ProblemTable.Of(failure.Code);
        LogHandled(logger, info.Type, failure.Message);
        httpContext.Response.StatusCode = info.Status;
        var problem = new ProblemDetails { Status = info.Status, Title = info.Title, Type = info.Type, Detail = failure.Message };
        var context = new ProblemDetailsContext { HttpContext = httpContext, ProblemDetails = problem, Exception = failure };
        if (await problems.TryWriteAsync(context))
        {
            return true;
        }

        // No writer accepted the request (an Accept header without JSON): the status must not be lost, so write it as JSON anyway.
        problem.Extensions["traceId"] = Activity.Current?.Id ?? httpContext.TraceIdentifier;
        await httpContext.Response.WriteAsJsonAsync(problem, (JsonSerializerOptions?)null, "application/problem+json", cancellationToken);
        return true;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "{Type}: {Detail}")]
    private static partial void LogHandled(ILogger logger, string type, string detail);
}
