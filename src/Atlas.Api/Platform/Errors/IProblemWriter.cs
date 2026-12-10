using Microsoft.AspNetCore.Mvc;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The one place that writes the body of an error: the exception handler, the status-code pages and the guards of the pipeline all
/// use it, so every failure of the service has the shape of spec B001 whatever the client accepts (ADR 0008).
/// </summary>
internal interface IProblemWriter
{
    /// <summary>
    /// Sets the status of <paramref name="problem"/> and writes it as <c>application/problem+json</c>, through
    /// <see cref="IProblemDetailsService"/> when it accepts the request, otherwise by hand with the same four fields.
    /// </summary>
    /// <param name="context">The request that fails.</param>
    /// <param name="problem">The body; <see cref="ProblemDetails.Status"/> is required.</param>
    /// <param name="exception">The exception behind the failure, if there is one.</param>
    /// <param name="cancellationToken">Cancels the write of the answer.</param>
    Task WriteAsync(HttpContext context, ProblemDetails problem, Exception? exception, CancellationToken cancellationToken);
}
