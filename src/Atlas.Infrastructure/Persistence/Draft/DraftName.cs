namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>
/// A name of a knowledge from the dumps: title, redirect or Wikidata alias (source 1, 2, 3). Table <c>draft.name</c>, read only.
/// </summary>
public sealed class DraftName
{
    /// <summary>The knowledge that has the name.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>The name as written.</summary>
    public string Name { get; init; } = "";

    /// <summary>The name normalised by <c>atlas.norm</c>; reconciliation matches on it.</summary>
    public string Norm { get; init; } = "";

    /// <summary>True for the title of the article.</summary>
    public bool IsMain { get; init; }

    /// <summary>1 title, 2 redirect, 3 Wikidata alias.</summary>
    public short Source { get; init; }
}
