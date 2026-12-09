namespace Atlas.Service.Domain;

/// <summary>Link kind - the second layer. A growing dictionary: every new wording from the AI is added here. Table <c>atlas.link_kind</c>.</summary>
public sealed class LinkKind
{
    public int Id { get; private set; }

    public short FamilyId { get; set; }

    public LinkFamily? Family { get; set; }

    public string Label { get; set; } = "";

    public string? ReverseLabel { get; set; }

    public int? SameAsId { get; set; }

    public LinkKind? SameAs { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
