namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Large area of a knowledge, main and second (probe 020). Table <c>draft.area</c>, read only.</summary>
public sealed class DraftArea
{
    public int KnowledgeId { get; init; }

    public string Area { get; init; } = "";

    public float Share { get; init; }

    public string? SecondArea { get; init; }

    public float? SecondShare { get; init; }

    public string Basis { get; init; } = "";
}
