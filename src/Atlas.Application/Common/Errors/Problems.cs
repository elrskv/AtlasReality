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
