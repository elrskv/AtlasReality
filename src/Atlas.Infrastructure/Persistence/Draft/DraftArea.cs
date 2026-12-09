namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Large area of a knowledge, main and second (probe 020). Table <c>draft.area</c>, read only.</summary>
public sealed class DraftArea
{
    /// <summary>The knowledge number.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>Code of the main large area (<c>draft.large_area.code</c>).</summary>
    public string Area { get; init; } = "";

    /// <summary>Share of the votes the main area won.</summary>
    public float Share { get; init; }

    /// <summary>Code of the second large area; null when there is none (it is found poorly, probe 020).</summary>
    public string? SecondArea { get; init; }

    /// <summary>Share of the second area.</summary>
    public float? SecondShare { get; init; }

    /// <summary>What the area was decided on (votes of Wikidata, categories, links).</summary>
    public string Basis { get; init; } = "";
}
