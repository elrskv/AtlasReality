namespace Atlas.Application.Common.Errors;

internal static class Problems
{
    public const string Unexpected = "unexpected";

    /// <summary>
    /// ProblemDetails for the whole app. An <see cref="AtlasException"/> is written by the exception handler of the API from
    /// <see cref="ProblemTable"/> and is left alone here; any other exception becomes <c>unexpected</c>, its details go to the log.
    /// </summary>
    public static IServiceCollection AddAtlasProblems(this IServiceCollection services) => services.AddProblemDetails(o =>
        o.CustomizeProblemDetails = Customize);

    private static void Customize(ProblemDetailsContext context)
    {
        var problem = context.ProblemDetails;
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
                var info = ProblemTable.Of(ProblemCode.InvalidInput);
                (problem.Type, problem.Title, problem.Detail) = (info.Type, info.Title, "Тело или параметр запроса не удаётся прочитать.");
            }
            else if (bad.StatusCode == StatusCodes.Status404NotFound)
            {
                var info = ProblemTable.Of(ProblemCode.NotFound);
                (problem.Type, problem.Title) = (info.Type, info.Title);
            }
            // 413, 415 and the rest: no code of ours fits, the status and the type of the framework stand.

            return;
        }

        if (context.Exception is System.Text.Json.JsonException && problem.Status == StatusCodes.Status400BadRequest)
        {
            // JsonException from the body reader of the framework; one from a handler is a 500 and does not come here.
            var info = ProblemTable.Of(ProblemCode.InvalidInput);
            (problem.Type, problem.Title, problem.Detail) = (info.Type, info.Title, "Тело или параметр запроса не удаётся прочитать.");
            return;
        }

        var unexplained = problem.Status == StatusCodes.Status500InternalServerError && problem.Type is null or "" or "about:blank";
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

    private static bool IsDefaultType(string? type) =>
        type is null or "" or "about:blank" || type.StartsWith("https://tools.ietf.org/", StringComparison.Ordinal);
}
