using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Stars;

/// <summary>The card the AI wrote: the current description and the links it chose.</summary>
/// <param name="Description">The card text, Russian.</param>
/// <param name="Verification">Verification step of the description (constitution, article 10).</param>
/// <param name="Links">The links the AI chose, as ways.</param>
public sealed record CardView(string Description, Verification Verification, IReadOnlyList<Way> Links);
