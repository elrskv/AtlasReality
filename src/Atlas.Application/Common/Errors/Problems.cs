using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Application.Common.Errors;

internal static class Problems
{
    public const string Unexpected = "unexpected";

    public static ProblemHttpResult ToProblem(this Failure failure)
    {
        var (status, title, type) = failure.Code switch
        {
            ProblemCode.InvalidInput => (StatusCodes.Status400BadRequest, "Invalid input", "invalid-input"),
            ProblemCode.NotFound => (StatusCodes.Status404NotFound, "Not found", "not-found"),
            ProblemCode.AiTimeout => (StatusCodes.Status504GatewayTimeout, "The AI did not answer in time", "ai-timeout"),
            ProblemCode.AiBadAnswer => (StatusCodes.Status502BadGateway, "The AI answered in a wrong form", "ai-bad-answer"),
            ProblemCode.AiUnavailable => (StatusCodes.Status502BadGateway, "The AI is unavailable", "ai-unavailable"),
            ProblemCode.NothingBehind => (StatusCodes.Status409Conflict, "Nothing behind", "nothing-behind"),
            _ => throw new ArgumentOutOfRangeException(nameof(failure)),
        };
        return TypedResults.Problem(detail: failure.Detail, statusCode: status, title: title, type: type);
    }

    private static bool IsDefaultType(string? type) =>
        type is null or "" or "about:blank" || type.StartsWith("https://tools.ietf.org/", StringComparison.Ordinal);

    /// <summary>Unexpected errors: one handler for the whole app answers with ProblemDetails, the exception goes to the log.</summary>
    public static IServiceCollection AddAtlasProblems(this IServiceCollection services) => services.AddProblemDetails(o =>
        o.CustomizeProblemDetails = context =>
        {
            var unexplained = context.ProblemDetails.Status == StatusCodes.Status500InternalServerError
                && context.ProblemDetails.Type is null or "" or "about:blank";
            if (context.Exception is not null || unexplained)
            {
                context.ProblemDetails.Type = Unexpected;
                context.ProblemDetails.Detail = "Неожиданная ошибка сервиса. Подробности — в журнале.";
            }
            else if (IsDefaultType(context.ProblemDetails.Type))
            {
                // Answers made by the framework itself: input validation, an unknown address.
                (context.ProblemDetails.Type, context.ProblemDetails.Detail) = context.ProblemDetails.Status switch
                {
                    StatusCodes.Status400BadRequest => ("invalid-input", context.ProblemDetails.Detail ?? "Неверный запрос."),
                    StatusCodes.Status404NotFound => ("not-found", context.ProblemDetails.Detail ?? "Такого адреса нет."),
                    _ => (context.ProblemDetails.Type, context.ProblemDetails.Detail),
                };
            }
        });
}
