using Atlas.Application.Common.Errors;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The one place that writes the body of an error: the exception handler, the status-code pages and the guards of the pipeline all
/// use it, so every failure of the service has the shape of spec B001 whatever the client accepts (ADR 0008). It takes keys of
/// messages, not texts: the texts come from the resources in the language of the request (ADR 0009), so an English string cannot reach
/// a client by this way.
/// </summary>
internal interface IProblemWriter
{
    /// <summary>
    /// Writes the error as <c>application/problem+json</c> with the four fields <c>type</c>, <c>title</c>, <c>status</c> and
    /// <c>detail</c>, through <see cref="IProblemDetailsService"/> when it accepts the request, otherwise by hand with the same fields.
    /// </summary>
    /// <param name="context">The request that fails.</param>
    /// <param name="info">Status, <c>type</c> and the key of the <c>title</c>.</param>
    /// <param name="detail">The key and the values of the <c>detail</c>.</param>
    /// <param name="exception">The exception behind the failure, if there is one.</param>
    /// <param name="cancellationToken">Cancels the write of the answer.</param>
    Task WriteAsync(HttpContext context, ProblemInfo info, Message detail, Exception? exception, CancellationToken cancellationToken);
}
