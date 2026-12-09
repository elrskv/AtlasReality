namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Every name of a knowledge, from the draft and from the author's layer. View <c>atlas.name_lookup</c>.</summary>
public sealed class NameLookup
{
    /// <summary>The normalised name.</summary>
    public string Norm { get; init; } = "";

    /// <summary>The knowledge that has the name.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>The name as written.</summary>
    public string Name { get; init; } = "";

    /// <summary><c>draft</c> or <c>atlas</c>.</summary>
    public string Layer { get; init; } = "";
}
