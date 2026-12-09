using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// Names that Wikipedia does not have: names of knowledge outside the registry, variants from the AI and the author. Wikipedia names live
/// in draft.name. Table <c>atlas.name</c>.
/// </summary>
public sealed class KnowledgeName
{
    /// <summary>Database-issued key of the name.</summary>
    public int Id { get; private set; }

    /// <summary>The knowledge that has the name.</summary>
    public int KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>The name as written.</summary>
    public string Name { get; set; } = "";

    /// <summary>The name normalised by <c>atlas.norm</c>; reconciliation matches on it.</summary>
    public string Norm { get; set; } = "";

    /// <summary>Who gave the name (AI or author).</summary>
    public NameSource Source { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
