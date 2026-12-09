namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>A knowledge tied to an area-knowledge, with weight and rank (probe 020). Table <c>draft.area_tie</c>, read only.</summary>
public sealed class DraftAreaTie
{
    /// <summary>The knowledge that belongs to the area.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>The area-knowledge (a knowledge that Wikidata calls a sphere, genre or sport).</summary>
    public int NodeId { get; init; }

    /// <summary>Strength of the tie.</summary>
    public float Weight { get; init; }

    /// <summary>True when a source states the tie directly rather than the loader inferring it.</summary>
    public bool Stated { get; init; }

    /// <summary>Place in the order of the ties of the knowledge; the first three or four are its areas.</summary>
    public short Rank { get; init; }
}
