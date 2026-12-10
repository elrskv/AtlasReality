using System.Text.Json;
using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;

namespace Atlas.Api.Platform.Errors;

/// <summary>Writes the body of an error (see <see cref="IProblemWriter"/>); the only place where a message gets its text.</summary>
internal sealed class ProblemWriter(IProblemDetailsService problems, IStringLocalizer<Messages> localizer) : IProblemWriter
{
    /// <inheritdoc />
    public async Task WriteAsync(
        HttpContext context, ProblemInfo info, Message detail, Exception? exception, CancellationToken cancellationToken)
    {
        context.Response.StatusCode = info.Status;
        var problem = new ProblemDetails();
        Fill(problem, info, detail, localizer);
        // Through IProblemDetailsService, not written by hand, when it takes the request: its writers run CustomizeProblemDetails
        // (Problems.cs), so every failure in the service has the same shape. Customize leaves a problem with our type alone.
        var details = new ProblemDetailsContext { HttpContext = context, ProblemDetails = problem, Exception = exception };
        if (await problems.TryWriteAsync(details))
        {
            return;
        }

        // No writer accepted the request (an Accept header without JSON): the status must not be lost, so write the body anyway.
        await context.Response.WriteAsJsonAsync(problem, (JsonSerializerOptions?)null, "application/problem+json", cancellationToken);
    }

    /// <summary>
    /// Puts the four fields into a problem: the status and the <c>type</c> of the row, the title and the detail from the resources.
    /// Every path that writes a problem - the writer itself and <c>CustomizeProblemDetails</c> - ends here.
    /// </summary>
    /// <param name="problem">The problem to fill; whatever it had in these fields is replaced.</param>
    /// <param name="info">Status, <c>type</c> and the key of the title.</param>
    /// <param name="detail">The key and the values of the detail.</param>
    /// <param name="localizer">The messages of the service in the language of the request.</param>
    internal static void Fill(ProblemDetails problem, ProblemInfo info, Message detail, IStringLocalizer<Messages> localizer)
    {
        problem.Status = info.Status;
        problem.Type = info.Type;
        problem.Title = localizer[info.TitleKey.Name].Value;
        problem.Detail = localizer[detail.Key, [.. detail.Arguments.Select(a => a ?? "")]].Value;
    }
}
