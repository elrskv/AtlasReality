using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Claim - the third layer of a link: one sentence about a link or about a knowledge itself. Table <c>atlas.claim</c>.</summary>
public sealed class Claim
{
    public int Id { get; private set; }

    public int? LinkId { get; set; }

    public Link? Link { get; set; }

    public int? KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public string Body { get; set; } = "";

    public EpistemicStatus? EpistemicStatus { get; set; }

    public Verification Verification { get; set; }

    public int GenerationId { get; set; }

    public Generation? Generation { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
