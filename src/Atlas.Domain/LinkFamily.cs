namespace Atlas.Domain;

/// <summary>
/// Link family - the first layer of a link. The rows are data, not structure: the list can change without touching the schema. Table
/// <c>atlas.link_family</c>.
/// </summary>
public sealed class LinkFamily
{
    /// <summary>Key of the family; seeded by migration, not issued by the database.</summary>
    public short Id { get; set; }

    /// <summary>Short stable code of the family, in English.</summary>
    public string Code { get; set; } = "";

    /// <summary>Display label of the family, in Russian.</summary>
    public string Label { get; set; } = "";

    /// <summary>Order in which families are shown (the compass of the sky).</summary>
    public short Position { get; set; }
}
