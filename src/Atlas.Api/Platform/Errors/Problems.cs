using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The ProblemDetails setup of the whole app (ADR 0008): one place that decides what every failure looks like to the client.
/// </summary>
internal static class Problems
{
    /// <summary>
    /// ProblemDetails for the whole app. An <see cref="AtlasException"/> is written by the exception handler of the API from
    /// <see cref="ProblemTable"/>; an answer of the framework gets its type, title and detail here, from the same table.
    /// </summary>
    public static IServiceCollection AddAtlasProblems(this IServiceCollection services)
    {
        services.AddSingleton<IProblemWriter, ProblemWriter>();
        // Before the writer of the framework (AddProblemDetails adds its own after ours): the first that can write is used.
        services.AddSingleton<IProblemDetailsWriter, AnyAcceptProblemDetailsWriter>();
        return services.AddProblemDetails(o => o.CustomizeProblemDetails = Customize);
    }

    /// <summary>
    /// The status-code pages: an empty answer with an error status (an unknown address, a closed description, a 413) gets the body of the
    /// service for any <c>Accept</c>, not the framework's own page or text (spec B002, clarification 7).
    /// </summary>
    /// <param name="app">The pipeline.</param>
    public static IApplicationBuilder UseAtlasStatusCodePages(this IApplicationBuilder app)
    {
        return app.UseStatusCodePages(context =>
        {
            (ProblemInfo info, Message detail) = ProblemTable.Describe(context.HttpContext.Response.StatusCode, null);
            return context.HttpContext.RequestServices.GetRequiredService<IProblemWriter>()
                .WriteAsync(context.HttpContext, info, detail, null, context.HttpContext.RequestAborted);
        });
    }

    // The body has exactly four fields: type, title, status, detail (spec B001, clarification 4). The framework adds traceId, and a
    // validation failure is an HttpValidationProblemDetails with an errors member: both go. A problem with a type of ours was written
    // by IProblemWriter and is complete; one with the framework's type ("about:blank" or an RFC link) is the framework's own answer
    // (a failed attribute check, an empty 400) and its title and detail are replaced always.
    internal static void Customize(ProblemDetailsContext context)
    {
        ProblemDetails problem = context.ProblemDetails;
        if (IsFrameworkType(problem.Type))
        {
            int status = problem.Status ?? StatusCodes.Status500InternalServerError;
            (ProblemInfo info, Message detail) = ProblemTable.Describe(status, context.Exception);
            IStringLocalizer<Messages> localizer = context.HttpContext.RequestServices.GetRequiredService<IStringLocalizer<Messages>>();
            ProblemWriter.Fill(problem, info, detail, localizer);
        }

        problem.Extensions.Remove("traceId");
        if (problem is HttpValidationProblemDetails validation)
        {
            // The serializer writes the runtime type of what the context holds, so a plain ProblemDetails has no errors member.
            context.ProblemDetails = new ProblemDetails
            {
                Status = validation.Status,
                Title = validation.Title,
                Type = validation.Type,
                Detail = validation.Detail,
            };
        }
    }

    private static bool IsFrameworkType(string? type) =>
        type is null or "" or "about:blank" || type.StartsWith("https://tools.ietf.org/", StringComparison.Ordinal);
}
