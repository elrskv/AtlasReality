namespace Atlas.Application.Common.Errors;

/// <summary>
/// Keys of the messages that Application and Infrastructure raise (ADR 0009). A key is a typed constant: its type says how many
/// values the text takes. <c>MessageResourcesTests</c> checks that every key has an entry in the resources of every language, that
/// the entry has exactly the placeholders <c>{0}</c>..<c>{n-1}</c> and that no entry is without a key. The keys that
/// <c>Atlas.Api</c> itself writes are in its <c>MessageKeys</c>.
/// </summary>
public static class MessageKey
{
    /// <summary>The question is empty (after cleaning).</summary>
    public static readonly MessageKey0 QuestionEmpty = new("invalid-input.detail.question-empty");

    /// <summary>The question is longer than the limit; <c>{0}</c> is the limit.</summary>
    public static readonly MessageKey1<int> QuestionTooLong = new("invalid-input.detail.question-too-long");

    /// <summary>The number of the next question is not 1..3.</summary>
    public static readonly MessageKey0 NextQuestionNumber = new("invalid-input.detail.next-question-number");

    /// <summary>The number of the submission (<c>Idempotency-Key</c>) is not a UUID.</summary>
    public static readonly MessageKey0 SubmissionIdInvalid = new("invalid-input.detail.submission-id");

    /// <summary>No question was asked with this number of submission.</summary>
    public static readonly MessageKey0 SubmissionMissing = new("not-found.detail.submission");

    /// <summary>There is no such question; <c>{0}</c> is its number.</summary>
    public static readonly MessageKey1<int> QuestionMissing = new("not-found.detail.question");

    /// <summary>There is no such knowledge; <c>{0}</c> is its number.</summary>
    public static readonly MessageKey1<int> KnowledgeMissing = new("not-found.detail.knowledge");

    /// <summary>The question has no such next question; <c>{0}</c> is the question, <c>{1}</c> the number of the next one.</summary>
    public static readonly MessageKey2<int, int> NextQuestionMissing = new("not-found.detail.next-question");

    /// <summary>A step back along an empty trail.</summary>
    public static readonly MessageKey0 NothingBehind = new("nothing-behind.detail");

    /// <summary>The answer to this question is still being written.</summary>
    public static readonly MessageKey0 QuestionInProgress = new("question-in-progress.detail");

    /// <summary>The submission number is taken by another question.</summary>
    public static readonly MessageKey0 SubmissionMismatch = new("submission-mismatch.detail");

    /// <summary>The card of the knowledge is still being written.</summary>
    public static readonly MessageKey0 CardInProgress = new("card-in-progress.detail");

    /// <summary>The links of the knowledge are still being searched for.</summary>
    public static readonly MessageKey0 LinksInProgress = new("links-in-progress.detail");

    /// <summary>The knowledge has no card yet.</summary>
    public static readonly MessageKey0 CardMissing = new("card-missing.detail");

    /// <summary>Checking cards is off on this instance.</summary>
    public static readonly MessageKey0 VerificationOff = new("verification-off.detail");

    /// <summary>The daily cap of checks is spent.</summary>
    public static readonly MessageKey0 VerificationCap = new("verification-cap.detail");

    /// <summary>A dry run was asked on a database that is not a copy.</summary>
    public static readonly MessageKey0 DryRunForbidden = new("dry-run-forbidden.detail");

    /// <summary>The AI did not answer in time (one text for every cause of a missed term).</summary>
    public static readonly MessageKey0 AiTimeout = new("ai-timeout.detail");

    /// <summary>The answer of the AI has no JSON object.</summary>
    public static readonly MessageKey0 AiNoJsonObject = new("ai-bad-answer.detail.no-json-object");

    /// <summary>The answer of the AI is not valid JSON.</summary>
    public static readonly MessageKey0 AiNotJson = new("ai-bad-answer.detail.not-json");

    /// <summary>The answer of the AI has no <c>answer</c>.</summary>
    public static readonly MessageKey0 AiNoAnswer = new("ai-bad-answer.detail.no-answer");

    /// <summary>The answer of the AI has no <c>route</c>.</summary>
    public static readonly MessageKey0 AiNoRoute = new("ai-bad-answer.detail.no-route");

    /// <summary>A step of the route has no name; <c>{0}</c> is the number of the step.</summary>
    public static readonly MessageKey1<int> AiStepWithoutName = new("ai-bad-answer.detail.step-without-name");

    /// <summary>The route has too few or too many steps; <c>{0}</c> is how many it has, <c>{1}</c> the most allowed.</summary>
    public static readonly MessageKey2<int, int> AiStepCount = new("ai-bad-answer.detail.step-count");

    /// <summary>The answer of the AI has no <c>next</c>.</summary>
    public static readonly MessageKey0 AiNoNext = new("ai-bad-answer.detail.no-next");

    /// <summary>The follow-up questions are not exactly three non-empty ones.</summary>
    public static readonly MessageKey0 AiNextCount = new("ai-bad-answer.detail.next-count");

    /// <summary>The AI wrote no description for the card.</summary>
    public static readonly MessageKey0 AiCardNoDescription = new("ai-bad-answer.detail.card-no-description");

    /// <summary>The description of the card has a mention bracket that is not closed, or one nested in another.</summary>
    public static readonly MessageKey0 AiCardBrackets = new("ai-bad-answer.detail.card-brackets");

    /// <summary>No link of the card answer is usable.</summary>
    public static readonly MessageKey0 AiCardNoLinks = new("ai-bad-answer.detail.card-no-links");

    /// <summary>The AI wrote no paragraph for "more".</summary>
    public static readonly MessageKey0 AiMoreNoParagraph = new("ai-bad-answer.detail.more-no-paragraph");

    /// <summary>The paragraph of "more" is longer than the card and not even its first sentence fits.</summary>
    public static readonly MessageKey0 AiMoreTooLong = new("ai-bad-answer.detail.more-too-long");

    /// <summary>The <c>claude</c> command is not found.</summary>
    public static readonly MessageKey0 AiCommandMissing = new("ai-unavailable.detail.command-missing");

    /// <summary>The <c>claude</c> command did not start.</summary>
    public static readonly MessageKey0 AiCommandNotStarted = new("ai-unavailable.detail.command-not-started");

    /// <summary>The <c>claude</c> command ended with an error or printed no JSON envelope.</summary>
    public static readonly MessageKey0 AiCommandFailed = new("ai-unavailable.detail.command-failed");

    /// <summary>Claude Code reported an error in its envelope.</summary>
    public static readonly MessageKey0 AiReportedError = new("ai-unavailable.detail.reported-error");

    /// <summary>The folder of recorded answers does not exist; <c>{0}</c> is its path.</summary>
    public static readonly MessageKey1<string> AiReplayFolderMissing = new("ai-unavailable.detail.replay-folder-missing");

    /// <summary>No answer is recorded for the question; <c>{0}</c> is the question.</summary>
    public static readonly MessageKey1<string> AiReplayMissing = new("ai-unavailable.detail.replay-missing");
}
