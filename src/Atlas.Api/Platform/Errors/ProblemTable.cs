using Atlas.Application.Common.Errors;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The one table "code - status, title, type" (ADR 0008). The exception handler of the API writes ProblemDetails from it.
/// </summary>
internal static class ProblemTable
{
    /// <summary>Status, title and type for a code; an unknown code is a programming error.</summary>
    /// <param name="code">The failure code.</param>
    public static ProblemInfo Of(ProblemCode code)
    {
        return code switch
        {
            ProblemCode.InvalidInput => new(StatusCodes.Status400BadRequest, "Invalid input", "invalid-input"),
            ProblemCode.NotFound => new(StatusCodes.Status404NotFound, "Not found", "not-found"),
            ProblemCode.AiTimeout => new(StatusCodes.Status504GatewayTimeout, "The AI did not answer in time", "ai-timeout"),
            ProblemCode.AiBadAnswer => new(StatusCodes.Status502BadGateway, "The AI answered in a wrong form", "ai-bad-answer"),
            ProblemCode.AiUnavailable => new(StatusCodes.Status502BadGateway, "The AI is unavailable", "ai-unavailable"),
            ProblemCode.NothingBehind => new(StatusCodes.Status409Conflict, "Nothing behind", "nothing-behind"),
            _ => throw new ArgumentOutOfRangeException(nameof(code)),
        };
    }
}
