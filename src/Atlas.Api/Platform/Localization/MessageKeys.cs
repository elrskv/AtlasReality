using Atlas.Application.Common.Errors;

namespace Atlas.Api.Platform.Localization;

/// <summary>
/// Keys of the messages that <c>Atlas.Api</c> itself writes (ADR 0009): <c>&lt;type&gt;.title</c>,
/// <c>&lt;type&gt;.detail[.&lt;case&gt;]</c> and <c>&lt;what&gt;.text</c>; the keys that Application and
/// Infrastructure raise are in <see cref="MessageKey"/>. A key is a typed constant, never a string at the place of use; its type says
/// how many values the text takes. <c>MessageResourcesTests</c> checks
/// that every key has an entry in every language with exactly the placeholders of its type, and every entry has a key.
/// </summary>
internal static class MessageKeys
{
    /// <summary>The <c>title</c> of <c>invalid-input</c>.</summary>
    public static readonly MessageKey0 InvalidInputTitle = new("invalid-input.title");

    /// <summary>The <c>title</c> of <c>not-found</c>.</summary>
    public static readonly MessageKey0 NotFoundTitle = new("not-found.title");

    /// <summary>The <c>title</c> of <c>ai-timeout</c>.</summary>
    public static readonly MessageKey0 AiTimeoutTitle = new("ai-timeout.title");

    /// <summary>The <c>title</c> of <c>ai-bad-answer</c>.</summary>
    public static readonly MessageKey0 AiBadAnswerTitle = new("ai-bad-answer.title");

    /// <summary>The <c>title</c> of <c>ai-unavailable</c>.</summary>
    public static readonly MessageKey0 AiUnavailableTitle = new("ai-unavailable.title");

    /// <summary>The <c>title</c> of <c>nothing-behind</c>.</summary>
    public static readonly MessageKey0 NothingBehindTitle = new("nothing-behind.title");

    /// <summary>The <c>title</c> of <c>question-in-progress</c>.</summary>
    public static readonly MessageKey0 QuestionInProgressTitle = new("question-in-progress.title");

    /// <summary>The <c>title</c> of <c>submission-mismatch</c>.</summary>
    public static readonly MessageKey0 SubmissionMismatchTitle = new("submission-mismatch.title");

    /// <summary>The <c>title</c> of <c>card-in-progress</c>.</summary>
    public static readonly MessageKey0 CardInProgressTitle = new("card-in-progress.title");

    /// <summary>The <c>title</c> of <c>links-in-progress</c>.</summary>
    public static readonly MessageKey0 LinksInProgressTitle = new("links-in-progress.title");

    /// <summary>The <c>title</c> of <c>card-missing</c>.</summary>
    public static readonly MessageKey0 CardMissingTitle = new("card-missing.title");

    /// <summary>The <c>title</c> of <c>verification-off</c>.</summary>
    public static readonly MessageKey0 VerificationOffTitle = new("verification-off.title");

    /// <summary>The <c>title</c> of <c>verification-cap</c>.</summary>
    public static readonly MessageKey0 VerificationCapTitle = new("verification-cap.title");

    /// <summary>The <c>title</c> of <c>dry-run-forbidden</c>.</summary>
    public static readonly MessageKey0 DryRunForbiddenTitle = new("dry-run-forbidden.title");

    /// <summary>The <c>title</c> of <c>forbidden-origin</c>.</summary>
    public static readonly MessageKey0 ForbiddenOriginTitle = new("forbidden-origin.title");

    /// <summary>The <c>title</c> of <c>method-not-allowed</c>.</summary>
    public static readonly MessageKey0 MethodNotAllowedTitle = new("method-not-allowed.title");

    /// <summary>The <c>title</c> of <c>unsupported-media-type</c>.</summary>
    public static readonly MessageKey0 UnsupportedMediaTypeTitle = new("unsupported-media-type.title");

    /// <summary>The <c>title</c> of <c>unexpected</c>.</summary>
    public static readonly MessageKey0 UnexpectedTitle = new("unexpected.title");

    /// <summary>The <c>title</c> of every <c>http-&lt;status&gt;</c> answer.</summary>
    public static readonly MessageKey0 HttpErrorTitle = new("http-error.title");

    /// <summary>The <c>detail</c> of a request the framework refused for its own reason (a failed attribute check, an empty 400).</summary>
    public static readonly MessageKey0 InvalidInputRequestDetail = new("invalid-input.detail.request");

    /// <summary>The <c>detail</c> when the body or a parameter cannot be read.</summary>
    public static readonly MessageKey0 InvalidInputUnreadableDetail = new("invalid-input.detail.unreadable");

    /// <summary>The <c>detail</c> of an unknown address.</summary>
    public static readonly MessageKey0 NotFoundAddressDetail = new("not-found.detail.address");

    /// <summary>The <c>detail</c> of the 403 for a foreign origin.</summary>
    public static readonly MessageKey0 ForbiddenOriginDetail = new("forbidden-origin.detail");

    /// <summary>The <c>detail</c> of a method the address does not take.</summary>
    public static readonly MessageKey0 MethodNotAllowedDetail = new("method-not-allowed.detail");

    /// <summary>The <c>detail</c> of a body that is not JSON.</summary>
    public static readonly MessageKey0 UnsupportedMediaTypeDetail = new("unsupported-media-type.detail");

    /// <summary>The <c>detail</c> of a failure nobody expected.</summary>
    public static readonly MessageKey0 UnexpectedDetail = new("unexpected.detail");

    /// <summary>The <c>detail</c> of every <c>http-&lt;status&gt;</c> answer; <c>{0}</c> is the status.</summary>
    public static readonly MessageKey1<int> HttpErrorDetail = new("http-error.detail");

    /// <summary>The plain text of the page while the sky is not built.</summary>
    public static readonly MessageKey0 SkyMissingText = new("sky-missing.text");
}
