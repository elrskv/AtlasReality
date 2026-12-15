using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards;

/// <summary>The card in the answer of a write: the same as <see cref="CardView"/> with ways and mentions that may have no number.</summary>
/// <param name="Description">The card text, Russian, without the marks of the mentions.</param>
/// <param name="Verification">Verification step of the description.</param>
/// <param name="Links">The links the AI chose, as ways.</param>
/// <param name="Check">Where the second pass stands; <c>none</c> in a trial run.</param>
/// <param name="Extended">The card was extended by "more" once.</param>
/// <param name="Corrections">What the second pass corrected, in words.</param>
/// <param name="Mentions">The pieces of the description that name another knowledge.</param>
public sealed record WrittenCardView(
    string Description,
    Verification Verification,
    IReadOnlyList<WrittenWay> Links,
    CardCheck Check,
    bool Extended,
    IReadOnlyList<string> Corrections,
    IReadOnlyList<WrittenMention> Mentions);
