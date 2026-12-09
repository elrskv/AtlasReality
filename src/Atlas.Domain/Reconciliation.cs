using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Reconciliation: every knowledge the AI named in generated text - how it was named and what it resolved to. Table <c>atlas.reconciliation</c>.</summary>
public sealed class Reconciliation
{
    public int Id { get; private set; }

    public int GenerationId { get; set; }

    public Generation? Generation { get; set; }

    public ReconciliationContext Context { get; set; }

    public string Said { get; set; } = "";

    public ReconciliationOutcome Outcome { get; set; }

    public int? KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public ResolvedBy? ResolvedBy { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
