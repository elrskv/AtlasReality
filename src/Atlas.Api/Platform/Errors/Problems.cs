using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.Mvc;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The ProblemDetails setup of the whole app (ADR 0008): one place that decides what every failure looks like to the client.
/// </summary>
internal static class Problems
{
    /// <summary>The <c>type</c> of every failure nobody expected: the client sees no details, the log has them.</summary>
    public const string Unexpected = "unexpected";

    /// <summary>
    /// ProblemDetails for the whole app. An <see cref="AtlasException"/> is written by the exception handler of the API from
    /// <see cref="ProblemTable"/> and is left alone here; any other exception becomes <c>unexpected</c>, its details go to the log.
    /// </summary>
    public static IServiceCollection AddAtlasProblems(this IServiceCollection services)
    {
        services.AddSingleton<IProblemWriter, ProblemWriter>();
        return services.AddProblemDetails(o => o.CustomizeProblemDetails = Customize);
    }

    /// <summary>
    /// The status-code pages: an empty answer with an error status (an unknown address, a closed description) gets the body of the
    /// service for any <c>Accept</c>, not the framework's own page or text (spec B002, "Отказ по Origin").
    /// </summary>
    /// <param name="app">The pipeline.</param>
    public static IApplicationBuilder UseAtlasStatusCodePages(this IApplicationBuilder app)
    {
        return app.UseStatusCodePages(context => context.HttpContext.RequestServices.GetRequiredService<IProblemWriter>().WriteAsync(
            context.HttpContext,
            new ProblemDetails { Status = context.HttpContext.Response.StatusCode },
            null,
            context.HttpContext.RequestAborted));
    }

    // The body has exactly four fields: type, title, status, detail (spec B001, clarification 4). The framework adds traceId, and a
    // validation failure is an HttpValidationProblemDetails with an errors member: both go.
    internal static void Customize(ProblemDetailsContext context)
    {
        Fill(context);
        context.ProblemDetails.Extensions.Remove("traceId");
        if (context.ProblemDetails is HttpValidationProblemDetails validation)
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

    private static void Fill(ProblemDetailsContext context)
    {
        ProblemDetails problem = context.ProblemDetails;
        // The exception handler already filled the problem from ProblemTable; do not overwrite it.
        if (context.Exception is AtlasException)
        {
            return;
        }

        if (context.Exception is BadHttpRequestException bad)
        {
            // The framework could not read the request: the status is the framework's own, never a failure of the service.
            problem.Status = bad.StatusCode;
            if (bad.StatusCode == StatusCodes.Status400BadRequest)
            {
                // The body or a parameter could not be bound (broken JSON, a string where a number is expected): invalid input.
                ProblemInfo info = ProblemTable.Of(ProblemCode.InvalidInput);
                (problem.Type, problem.Title, problem.Detail) = (info.Type, info.Title, "Тело или параметр запроса не удаётся прочитать.");
            }
            else if (bad.StatusCode == StatusCodes.Status404NotFound)
            {
                ProblemInfo info = ProblemTable.Of(ProblemCode.NotFound);
                (problem.Type, problem.Title) = (info.Type, info.Title);
            }
            // 413, 415 and the rest: no code of ours fits, the status and the type of the framework stand.

            return;
        }

        if (context.Exception is System.Text.Json.JsonException && problem.Status == StatusCodes.Status400BadRequest)
        {
            // JsonException from the body reader of the framework; one from a handler is a 500 and does not come here.
            ProblemInfo info = ProblemTable.Of(ProblemCode.InvalidInput);
            (problem.Type, problem.Title, problem.Detail) = (info.Type, info.Title, "Тело или параметр запроса не удаётся прочитать.");
            return;
        }

        // Anything else with a 500 is a bug: hide its text from the client (the handler logs it) and give it the fixed type.
        bool unexplained = problem.Status == StatusCodes.Status500InternalServerError && problem.Type is null or "" or "about:blank";
        if (context.Exception is not null || unexplained)
        {
            problem.Type = Unexpected;
            problem.Detail = "Неожиданная ошибка сервиса. Подробности — в журнале.";
        }
        else if (IsDefaultType(problem.Type))
        {
            // Answers made by the framework itself: input validation, an unknown address.
            (problem.Type, problem.Detail) = problem.Status switch
            {
                StatusCodes.Status400BadRequest => ("invalid-input", problem.Detail ?? "Неверный запрос."),
                StatusCodes.Status404NotFound => ("not-found", problem.Detail ?? "Такого адреса нет."),
                _ => (problem.Type, problem.Detail),
            };
        }
    }

    // The framework fills type with "about:blank" or an RFC link when it has no code of its own.
    private static bool IsDefaultType(string? type) =>
        type is null or "" or "about:blank" || type.StartsWith("https://tools.ietf.org/", StringComparison.Ordinal);
}
