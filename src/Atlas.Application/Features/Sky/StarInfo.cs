using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Features.Sky;

/// <summary>A star of the sky: a knowledge of a route or a visited one.</summary>
/// <param name="LargeArea">The main large area (<c>draft.large_area.code</c>); null when unknown.</param>
/// <param name="Generality">How many articles link to the knowledge.</param>
public sealed record StarInfo(int Id, string Name, KnowledgeKind? Kind, string? LargeArea, int Generality, bool Visited);
