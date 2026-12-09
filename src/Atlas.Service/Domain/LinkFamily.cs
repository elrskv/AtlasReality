namespace Atlas.Service.Domain;

/// <summary>Link family - the first layer of a link. The rows are data, not structure: the list can change without touching the schema. Table <c>atlas.link_family</c>.</summary>
public sealed class LinkFamily
{
    public short Id { get; set; }

    public string Code { get; set; } = "";

    public string Label { get; set; } = "";

    public short Position { get; set; }
}
