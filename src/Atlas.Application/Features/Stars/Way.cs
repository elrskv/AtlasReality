using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Stars;

/// <summary>
/// A way from a knowledge to another: a link of its card, a link the AI proposed (B004; it has a family, label and claim like a card
/// link), or a candidate from the article.
/// </summary>
/// <param name="To">The knowledge the way leads to.</param>
/// <param name="Name">Its title.</param>
/// <param name="Kind">Its kind; null when unknown.</param>
/// <param name="Family">Family of the link (<c>atlas.link_family.code</c>); null for a candidate the AI has not chosen.</param>
/// <param name="Label">How the card names the link; null for a candidate.</param>
/// <param name="Claim">The newest claim of the link, one sentence; null for a candidate.</param>
/// <param name="Status">The epistemic status of that claim; null for a candidate or when the AI named none.</param>
/// <param name="Confirmed">
/// The target is a knowledge a source stands behind (its origin is not <c>ai</c>); false for one the AI named that no article has.
/// </param>
public sealed record Way(
    int To,
    string Name,
    KnowledgeKind? Kind,
    string? Family,
    string? Label,
    string? Claim,
    EpistemicStatus? Status,
    bool Confirmed);
