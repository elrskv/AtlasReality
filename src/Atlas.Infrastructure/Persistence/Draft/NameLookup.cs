namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Every name of a knowledge, from the draft and from the author's layer. View <c>atlas.name_lookup</c>.</summary>
public sealed class NameLookup
{
    public string Norm { get; init; } = "";

    public int KnowledgeId { get; init; }

    public string Name { get; init; } = "";

    /// <summary><c>draft</c> or <c>atlas</c>.</summary>
    public string Layer { get; init; } = "";
}
