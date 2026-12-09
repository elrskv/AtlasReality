namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>A knowledge tied to an area-knowledge, with weight and rank (probe 020). Table <c>draft.area_tie</c>, read only.</summary>
public sealed class DraftAreaTie
{
    public int KnowledgeId { get; init; }

    public int NodeId { get; init; }

    public float Weight { get; init; }

    public bool Stated { get; init; }

    public short Rank { get; init; }
}
