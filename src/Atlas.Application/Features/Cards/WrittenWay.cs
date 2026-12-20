using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// A way in the answer of a write: the same as <see cref="Way"/>, but <c>to</c> is null for a knowledge that a trial run only
/// pretended to create (spec B003, "Пробный прогон"). The schema of the readings keeps <c>to</c> a number.
/// </summary>
/// <param name="To">The knowledge the way leads to; null when a trial run made it up and rolled it back.</param>
/// <param name="Name">Its title.</param>
/// <param name="Kind">Its kind; null when unknown.</param>
/// <param name="Family">Family of the link; null for a candidate.</param>
/// <param name="Label">How the card names the link; null for a candidate.</param>
/// <param name="Claim">The newest claim of the link; null for a candidate.</param>
/// <param name="Status">The epistemic status of that claim; null when none.</param>
/// <param name="Confirmed">The target is a knowledge a source stands behind (its origin is not <c>ai</c>).</param>
public sealed record WrittenWay(
    int? To,
    string Name,
    KnowledgeKind? Kind,
    string? Family,
    string? Label,
    string? Claim,
    EpistemicStatus? Status,
    bool Confirmed);
