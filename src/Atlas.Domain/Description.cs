using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Description of a knowledge written by the AI. Old versions are kept: one is current, the rest stay. Table <c>atlas.description</c>.</summary>
public sealed class Description
{
    public int Id { get; private set; }

    public int KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public int GenerationId { get; set; }

    public Generation? Generation { get; set; }

    public string Body { get; set; } = "";

    public Verification Verification { get; set; }

    public bool IsCurrent { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
