using Atlas.Application.Common.Errors;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The one table "code - status, title, type" (ADR 0008). The exception handler of the API writes ProblemDetails from it.
/// </summary>
internal static class ProblemTable
{
    /// <summary>
    /// The refusal of a request from a foreign site (spec B002, clarification 7): status and <c>type</c> only. It is not a
    /// <see cref="ProblemCode"/> (Application never raises it, the guard of the pipeline writes it), and its <c>title</c> and
    /// <c>detail</c> come from the resources (ADR 0009).
    /// </summary>
    public static readonly (int Status, string Type) ForbiddenOrigin = (StatusCodes.Status403Forbidden, "forbidden-origin");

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
