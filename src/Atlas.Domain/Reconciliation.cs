using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// Reconciliation: every knowledge the AI named in generated text - how it was named and what it resolved to. Table
/// <c>atlas.reconciliation</c>.
/// </summary>
public sealed class Reconciliation
{
    /// <summary>Database-issued key of the row.</summary>
    public int Id { get; private set; }

    /// <summary>The AI call whose text contained the name.</summary>
    public int GenerationId { get; set; }

    /// <summary>Navigation to <see cref="GenerationId"/>.</summary>
    public Generation? Generation { get; set; }

    /// <summary>Where in the generated text the name stood.</summary>
    public ReconciliationContext Context { get; set; }

    /// <summary>The name exactly as the AI wrote it.</summary>
    public string Said { get; set; } = "";

    /// <summary>What the name resolved to.</summary>
    public ReconciliationOutcome Outcome { get; set; }

    /// <summary>The resolved knowledge; null while an ambiguous name is not resolved.</summary>
    public int? KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>Who picked the knowledge for an ambiguous name; null otherwise.</summary>
    public ResolvedBy? ResolvedBy { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
