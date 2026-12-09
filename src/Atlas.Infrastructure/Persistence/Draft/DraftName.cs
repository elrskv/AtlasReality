namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>A name of a knowledge from the dumps: title, redirect or Wikidata alias (source 1, 2, 3). Table <c>draft.name</c>, read only.</summary>
public sealed class DraftName
{
    public int KnowledgeId { get; init; }

    public string Name { get; init; } = "";

    public string Norm { get; init; } = "";

    public bool IsMain { get; init; }

    public short Source { get; init; }
}
