namespace Atlas.Api.Platform.Errors;

/// <summary>
/// Writes every problem as JSON whatever the <c>Accept</c> header says, after <see cref="Problems.Customize"/>. The writer of the
/// framework steps aside for a client that does not accept JSON, and then the framework writes its own answers (a failed attribute
/// check, an unreadable body) without our shape: English text, an <c>errors</c> member, no specific detail. With this writer first
/// in line every answer has the four fields in Russian (constitution, article 15; spec B001, clarifications 4 and 19).
/// </summary>
internal sealed class AnyAcceptProblemDetailsWriter : IProblemDetailsWriter
{
    /// <inheritdoc />
    public bool CanWrite(ProblemDetailsContext context) => true;

    /// <inheritdoc />
    public ValueTask WriteAsync(ProblemDetailsContext context)
    {
        Problems.Customize(context);
        HttpResponse response = context.HttpContext.Response;
        if (context.ProblemDetails.Status is { } status)
        {
            response.StatusCode = status;
        }

        return new ValueTask(response.WriteAsJsonAsync(
            context.ProblemDetails, (System.Text.Json.JsonSerializerOptions?)null, "application/problem+json",
            context.HttpContext.RequestAborted));
    }
}
