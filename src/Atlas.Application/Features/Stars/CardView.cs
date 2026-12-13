using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Stars;

/// <summary>The card the AI wrote: the current description and the links it chose.</summary>
/// <param name="Description">The card text, Russian.</param>
/// <param name="Verification">Verification step of the description (constitution, article 10).</param>
/// <param name="Links">The links the AI chose, as ways.</param>
/// <param name="Check">Where the second pass stands for this description.</param>
/// <param name="Extended">The card was extended by "more" once.</param>
/// <param name="Corrections">What the second pass corrected, in words; empty when it corrected nothing.</param>
/// <param name="Mentions">The pieces of the description that name another knowledge.</param>
public sealed record CardView(
    string Description,
    Verification Verification,
    IReadOnlyList<Way> Links,
    CardCheck Check,
    bool Extended,
    IReadOnlyList<string> Corrections,
    IReadOnlyList<Mention> Mentions);
