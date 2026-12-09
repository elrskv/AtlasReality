using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Names that Wikipedia does not have: names of knowledge outside the registry, variants from the AI and the author. Wikipedia names live in draft.name. Table <c>atlas.name</c>.</summary>
public sealed class KnowledgeName
{
    public int Id { get; private set; }

    public int KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public string Name { get; set; } = "";

    public string Norm { get; set; } = "";

    public NameSource Source { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
