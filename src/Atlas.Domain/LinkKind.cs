namespace Atlas.Domain;

/// <summary>
/// Link kind - the second layer. A growing dictionary: every new wording from the AI is added here. Table <c>atlas.link_kind</c>.
/// </summary>
public sealed class LinkKind
{
    /// <summary>Database-issued key of the link kind.</summary>
    public int Id { get; private set; }

    /// <summary>The family (first layer) the kind belongs to.</summary>
    public short FamilyId { get; set; }

    /// <summary>Navigation to <see cref="FamilyId"/>.</summary>
    public LinkFamily? Family { get; set; }

    /// <summary>The wording of the link read from the source to the target.</summary>
    public string Label { get; set; } = "";

    /// <summary>The wording read the other way, when it differs.</summary>
    public string? ReverseLabel { get; set; }

    /// <summary>The kind this wording duplicates, so synonyms from the AI collapse into one; null for a canonical kind.</summary>
    public int? SameAsId { get; set; }

    /// <summary>Navigation to <see cref="SameAsId"/>.</summary>
    public LinkKind? SameAs { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
