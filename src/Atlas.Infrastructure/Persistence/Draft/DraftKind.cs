namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Kind of knowledge from Wikidata classes (probe 016). Text: the draft has codes the author's layer does not, such as service. Table <c>draft.kind</c>, read only.</summary>
public sealed class DraftKind
{
    public int KnowledgeId { get; init; }

    public string Kind { get; init; } = "";

    public string Basis { get; init; } = "";
}
