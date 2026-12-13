using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Infrastructure.Readers;

/// <summary>The card of one knowledge as the database holds it, read in one snapshot (plan B003, "CardReader").</summary>
/// <param name="DescriptionId">The number of the current description, the version the states of the second pass belong to.</param>
/// <param name="Description">The words of the card, without the marks of the mentions.</param>
/// <param name="Verification">The verification step of the current description.</param>
/// <param name="WrittenByService">The call that wrote the description has a prompt version of the service (<c>product-…</c>).</param>
/// <param name="Extended">The card was extended by "more" once.</param>
/// <param name="Corrections">What the second pass corrected, in words; empty when the current description is not its result.</param>
/// <param name="Mentions">The pieces of the words that name another knowledge.</param>
/// <param name="Links">The live links of the card as ways, in the order of the compass, with their newest claims.</param>
internal sealed record CardSnapshot(
    int DescriptionId,
    string Description,
    Verification Verification,
    bool WrittenByService,
    bool Extended,
    IReadOnlyList<string> Corrections,
    IReadOnlyList<Mention> Mentions,
    IReadOnlyList<Way> Links);
