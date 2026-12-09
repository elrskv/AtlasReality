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

        if (context.Exception is BadHttpRequestException or System.Text.Json.JsonException
            && problem.Status == StatusCodes.Status400BadRequest)
        {
            // The body or a parameter could not be bound (broken JSON, a string where a number is expected): invalid input, not a
            // failure. The framework answers 400 with the binding exception (BadHttpRequestException, or JsonException from the
            // body reader); a JsonException from a handler is a 500 and does not come here.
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
