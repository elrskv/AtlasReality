namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>
/// Kind of knowledge from Wikidata classes (probe 016). Text: the draft has codes the author's layer does not, such as service. Table
/// <c>draft.kind</c>, read only.
/// </summary>
public sealed class DraftKind
{
    /// <summary>The knowledge number.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>Kind code as text.</summary>
    public string Kind { get; init; } = "";

    /// <summary>What the kind was taken from (class of Wikidata or the rule for concepts).</summary>
    public string Basis { get; init; } = "";
}
