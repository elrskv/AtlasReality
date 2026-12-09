using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Features.Stars;

/// <summary>The card the AI wrote: the current description and the links it chose.</summary>
/// <param name="Verification">Verification step of the description (constitution, article 10).</param>
public sealed record CardView(string Description, Verification Verification, IReadOnlyList<Way> Links);
