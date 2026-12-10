using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace Atlas.Api.Platform.Errors;

/// <summary>Writes the body of an error (see <see cref="IProblemWriter"/>).</summary>
internal sealed class ProblemWriter(IProblemDetailsService problems) : IProblemWriter
{
    /// <inheritdoc />
    public async Task WriteAsync(HttpContext context, ProblemDetails problem, Exception? exception, CancellationToken cancellationToken)
    {
        int status = problem.Status ?? throw new ArgumentException("The status of the problem is required.", nameof(problem));
        context.Response.StatusCode = status;
        // Through IProblemDetailsService, not written by hand: its writers run CustomizeProblemDetails (Problems.cs),
        // so every failure in the service has the same shape.
        var details = new ProblemDetailsContext { HttpContext = context, ProblemDetails = problem, Exception = exception };
        if (await problems.TryWriteAsync(details))
        {
            return;
        }

        // No writer accepted the request (an Accept header without JSON): the status must not be lost, so write the body anyway.
        // The writers did not run, so what they would have filled in and customized is done here.
        problem.Title ??= ReasonPhrases.GetReasonPhrase(status);
        problem.Type ??= "about:blank";
        Problems.Customize(details);
        await context.Response.WriteAsJsonAsync(
            details.ProblemDetails, (JsonSerializerOptions?)null, "application/problem+json", cancellationToken);
    }
}
