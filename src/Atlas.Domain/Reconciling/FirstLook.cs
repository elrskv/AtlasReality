using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain.Reconciling;

/// <summary>A name after the first look: settled, or left for later with its options (rule, points 3-5).</summary>
public sealed record FirstLook(ReconciliationOutcome? Outcome, int? KnowledgeId, IReadOnlyList<NameMatch> Options, bool Disambiguation)
{
    public bool IsSettled => Outcome is not null;
}
