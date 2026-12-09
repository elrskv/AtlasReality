using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>Claim - the third layer of a link: one sentence about a link or about a knowledge itself. Table <c>atlas.claim</c>.</summary>
public sealed class Claim
{
    /// <summary>Database-issued key of the claim.</summary>
    public int Id { get; private set; }

    /// <summary>The link the claim is about; null when the claim is about a knowledge itself (exactly one of the two is set).</summary>
    public int? LinkId { get; set; }

    /// <summary>Navigation to <see cref="LinkId"/>.</summary>
    public Link? Link { get; set; }

    /// <summary>The knowledge the claim is about; null when the claim is about a link.</summary>
    public int? KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>The sentence itself, in Russian (the atlas content language, section 32).</summary>
    public string Body { get; set; } = "";

    /// <summary>How firmly the claim is known; null while nobody judged it.</summary>
    public EpistemicStatus? EpistemicStatus { get; set; }

    /// <summary>Step of the verification ladder the claim has reached (AI created, AI verified, has source, human verified).</summary>
    public Verification Verification { get; set; }

    /// <summary>The AI call that produced the claim.</summary>
    public int GenerationId { get; set; }

    /// <summary>Navigation to <see cref="GenerationId"/>.</summary>
    public Generation? Generation { get; set; }

    /// <summary>Set by the database on insert, never by the application (standard db-design).</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
