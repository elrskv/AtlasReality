using Microsoft.AspNetCore.Http.HttpResults;

namespace Atlas.Service.Platform;

/// <summary>Kinds of expected failure. The code is the <c>type</c> of the answer: clients tell failures apart by it.</summary>
public enum ProblemCode
{
    InvalidInput,
    NotFound,
    AiTimeout,
    AiBadAnswer,
    AiUnavailable,
}

/// <summary>An expected failure returned as a value, not thrown (backend standard, section 6). Detail is text for a person, in Russian.</summary>
public sealed record Failure(ProblemCode Code, string Detail);

public static class Problems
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
            _ => throw new ArgumentOutOfRangeException(nameof(failure)),
        };
        return TypedResults.Problem(detail: failure.Detail, statusCode: status, title: title, type: type);
    }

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
        });
}
