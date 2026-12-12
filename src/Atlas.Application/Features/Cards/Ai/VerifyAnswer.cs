using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>One edit of the text: the piece to find and what stands there instead.</summary>
/// <param name="Find">An exact piece of the text, marks included.</param>
/// <param name="Replace">What replaces it; may be empty.</param>
internal sealed record TextFix(string Find, string Replace);

/// <summary>What a check does to a link.</summary>
internal enum VerifyAction
{
    /// <summary>The claim of the link is replaced by a new one.</summary>
    Fix,

    /// <summary>The link is withdrawn.</summary>
    Drop,
}

/// <summary>A link the check changes; a link that is not listed is confirmed.</summary>
/// <param name="Id">The number of the link in <c>atlas.link</c>, one of those the request gave.</param>
/// <param name="Action">Fix or drop.</param>
/// <param name="Claim">The new claim of a fix; null for a drop.</param>
/// <param name="Status">The new epistemic status of a fix; null keeps the old one.</param>
internal sealed record VerifyLinkChange(int Id, VerifyAction Action, string? Claim, EpistemicStatus? Status);

/// <summary>The answer of the check: only what must change (spec B003, "Второй проход проверки", point 2).</summary>
/// <param name="Fixes">Edits of the text.</param>
/// <param name="Links">The links that change.</param>
/// <param name="Corrections">Short Russian sentences about what was corrected, for the reader.</param>
/// <param name="Json">The accepted object as text, from the first brace to the last: what <c>generation.raw_output</c> keeps.</param>
internal sealed record VerifyAnswer(
    IReadOnlyList<TextFix> Fixes, IReadOnlyList<VerifyLinkChange> Links, IReadOnlyList<string> Corrections, string Json);
