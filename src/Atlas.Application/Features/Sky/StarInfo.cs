using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Sky;

/// <summary>A star of the sky: a knowledge of a route or a visited one.</summary>
/// <param name="Id">The knowledge number.</param>
/// <param name="Name">Its title.</param>
/// <param name="Kind">Its kind; null when unknown.</param>
/// <param name="LargeArea">The main large area (<c>draft.large_area.code</c>); null when unknown.</param>
/// <param name="Generality">How many articles link to the knowledge.</param>
/// <param name="Visited">True when the author has entered the star.</param>
public sealed record StarInfo(int Id, string Name, KnowledgeKind? Kind, string? LargeArea, int Generality, bool Visited);
