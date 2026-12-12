using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// What a check looks at: the whole card, or only what "more" added to a card that was already checked (spec B003, "Второй проход
/// проверки", point 2).
/// </summary>
/// <param name="OnlyAdded">True when only the added paragraph and links are checked, the rest is given as context.</param>
/// <param name="Start">Where the added paragraph starts in the text; 0 for the whole card.</param>
internal readonly record struct VerifyScope(bool OnlyAdded, int Start)
{
    /// <summary>The whole card.</summary>
    public static VerifyScope Whole => new(false, 0);

    /// <summary>
    /// "Only the added" when the text was written by "more", the version before it was checked and the text begins with that version and a
    /// blank line; the whole card otherwise (a first check that failed, was deferred or never ran, a probe card). A version is
    /// <c>ai_verified</c> only if everything unchecked was in the scope.
    /// </summary>
    /// <param name="promptVersion">The prompt version of the call that wrote the current text.</param>
    /// <param name="body">The current text.</param>
    /// <param name="previousVerification">The step of the version just before it; null when there is none.</param>
    /// <param name="previousBody">The text of the version just before it.</param>
    public static VerifyScope Of(string? promptVersion, string body, Verification? previousVerification, string? previousBody)
    {
        if (promptVersion?.StartsWith(MorePrefix, StringComparison.Ordinal) != true
            || previousVerification != Verification.AiVerified || previousBody is null)
        {
            return Whole;
        }

        string head = previousBody + "\n\n";
        return body.StartsWith(head, StringComparison.Ordinal) ? new VerifyScope(true, head.Length) : Whole;
    }

    /// <summary>The start of the prompt version of every "more" this service writes.</summary>
    public const string MorePrefix = "product-card-more-";
}
