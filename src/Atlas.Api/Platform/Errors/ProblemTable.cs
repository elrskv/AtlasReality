using System.Text.Json;
using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;
using static Microsoft.AspNetCore.Http.StatusCodes;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The one table "code - status, type, title key" (ADR 0008, ADR 0009). Everything that goes out as ProblemDetails is described here:
/// the errors of the application by <see cref="ProblemCode"/>, the refusals of the pipeline by constants, the answers of the framework
/// by status.
/// </summary>
internal static class ProblemTable
{
    /// <summary>The refusal of a request from a foreign site (spec B002, clarification 7); the guard of the pipeline writes it.</summary>
    public static readonly ProblemInfo ForbiddenOrigin =
        new(Status403Forbidden, "forbidden-origin", MessageKeys.ForbiddenOriginTitle);

    /// <summary>A method the address does not take (spec B001, clarification 18).</summary>
    public static readonly ProblemInfo MethodNotAllowed =
        new(Status405MethodNotAllowed, "method-not-allowed", MessageKeys.MethodNotAllowedTitle);

    /// <summary>A body of a type the endpoint cannot read (spec B001, clarification 18).</summary>
    public static readonly ProblemInfo UnsupportedMediaType =
        new(Status415UnsupportedMediaType, "unsupported-media-type", MessageKeys.UnsupportedMediaTypeTitle);

    /// <summary>The <c>type</c> of every failure nobody expected: the client sees no details, the log has them.</summary>
    public static readonly ProblemInfo Unexpected =
        new(Status500InternalServerError, "unexpected", MessageKeys.UnexpectedTitle);

    /// <summary>Every row of the table with a fixed <c>type</c>: one per <see cref="ProblemCode"/> and the constants above.</summary>
    /// <remarks>The fall-back <c>http-&lt;status&gt;</c> has no row of its own: it has one pair of keys (<c>http-error.*</c>).</remarks>
    public static readonly IReadOnlyList<ProblemInfo> All =
    [
        .. Enum.GetValues<ProblemCode>().Select(Of),
        ForbiddenOrigin,
        MethodNotAllowed,
        UnsupportedMediaType,
        Unexpected,
    ];

    /// <summary>Status, type and title key for a code; an unknown code is a programming error.</summary>
    /// <param name="code">The failure code.</param>
    public static ProblemInfo Of(ProblemCode code)
    {
        return code switch
        {
            ProblemCode.InvalidInput => new(Status400BadRequest, "invalid-input", MessageKeys.InvalidInputTitle),
            ProblemCode.NotFound => new(Status404NotFound, "not-found", MessageKeys.NotFoundTitle),
            ProblemCode.AiTimeout => new(Status504GatewayTimeout, "ai-timeout", MessageKeys.AiTimeoutTitle),
            ProblemCode.AiBadAnswer => new(Status502BadGateway, "ai-bad-answer", MessageKeys.AiBadAnswerTitle),
            ProblemCode.AiUnavailable => new(Status502BadGateway, "ai-unavailable", MessageKeys.AiUnavailableTitle),
            ProblemCode.NothingBehind => new(Status409Conflict, "nothing-behind", MessageKeys.NothingBehindTitle),
            ProblemCode.QuestionInProgress => new(Status409Conflict, "question-in-progress", MessageKeys.QuestionInProgressTitle),
            ProblemCode.SubmissionMismatch => new(Status422UnprocessableEntity, "submission-mismatch", MessageKeys.SubmissionMismatchTitle),
            ProblemCode.CardInProgress => new(Status409Conflict, "card-in-progress", MessageKeys.CardInProgressTitle),
            ProblemCode.LinksInProgress => new(Status409Conflict, "links-in-progress", MessageKeys.LinksInProgressTitle),
            ProblemCode.CardMissing => new(Status404NotFound, "card-missing", MessageKeys.CardMissingTitle),
            ProblemCode.VerificationOff => new(Status409Conflict, "verification-off", MessageKeys.VerificationOffTitle),
            ProblemCode.VerificationCap => new(Status409Conflict, "verification-cap", MessageKeys.VerificationCapTitle),
            ProblemCode.DryRunForbidden => new(Status403Forbidden, "dry-run-forbidden", MessageKeys.DryRunForbiddenTitle),
            _ => throw new ArgumentOutOfRangeException(nameof(code)),
        };
    }

    /// <summary>
    /// The row for an answer the framework makes or an error it raises, by status (spec B001, clarification 18): 400 is
    /// <c>invalid-input</c>, 404 <c>not-found</c>, 405 and 415 have their own, any other status (413, 409 and 422 included) is
    /// <c>http-&lt;status&gt;</c> with the one pair of keys <c>http-error.*</c>.
    /// </summary>
    /// <param name="status">The HTTP status of the answer.</param>
    public static ProblemInfo OfFrameworkStatus(int status)
    {
        return status switch
        {
            Status400BadRequest => Of(ProblemCode.InvalidInput),
            Status404NotFound => Of(ProblemCode.NotFound),
            Status405MethodNotAllowed => MethodNotAllowed,
            Status415UnsupportedMediaType => UnsupportedMediaType,
            _ => new(status, $"http-{status}", MessageKeys.HttpErrorTitle),
        };
    }

    /// <summary>
    /// True for the exception the JSON reader of the framework throws for a <c>charset</c> of the <c>Content-Type</c> it does not know:
    /// the fault is the client's. Recognised by where it is thrown, not by its text, so that no other
    /// <see cref="InvalidOperationException"/> is taken for a client's error.
    /// </summary>
    /// <param name="exception">What was thrown, if anything was.</param>
    public static bool IsUnknownBodyCharset(Exception? exception)
    {
        return exception is InvalidOperationException { InnerException: ArgumentException, TargetSite.DeclaringType: { } thrower }
            && thrower == typeof(HttpRequestJsonExtensions);
    }

    /// <summary>
    /// The row and the <c>detail</c> for an answer that has no <see cref="AtlasException"/> behind it: an answer of the framework by its
    /// status, an error the framework raised while reading the request, or anything nobody expected (500, with an exception or
    /// without).
    /// </summary>
    /// <param name="status">The HTTP status the answer has or the exception asks for.</param>
    /// <param name="exception">What was thrown, if anything was.</param>
    public static (ProblemInfo Info, Message Detail) Describe(int status, Exception? exception)
    {
        bool unreadable = exception is BadHttpRequestException { StatusCode: Status400BadRequest }
            || (exception is JsonException && status == Status400BadRequest)
            || (IsUnknownBodyCharset(exception) && status == Status400BadRequest);
        if (exception is BadHttpRequestException bad)
        {
            status = bad.StatusCode;
        }
        else if (!unreadable && (exception is not null || status == Status500InternalServerError))
        {
            // A bug, or a 500 nobody explained: the details stay in the log.
            return (Unexpected, MessageKeys.UnexpectedDetail.With());
        }

        ProblemInfo info = OfFrameworkStatus(status);
        Message detail = status switch
        {
            Status400BadRequest => unreadable
                ? MessageKeys.InvalidInputUnreadableDetail.With()
                : MessageKeys.InvalidInputRequestDetail.With(),
            Status404NotFound => MessageKeys.NotFoundAddressDetail.With(),
            Status405MethodNotAllowed => MessageKeys.MethodNotAllowedDetail.With(),
            Status415UnsupportedMediaType => MessageKeys.UnsupportedMediaTypeDetail.With(),
            _ => MessageKeys.HttpErrorDetail.With(status),
        };
        return (info, detail);
    }
}
