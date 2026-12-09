using Atlas.Domain.Codes;

namespace Atlas.Domain.Reconciling;

/// <summary>A name after the first look: settled, or left for later with its options (rule, points 3-5).</summary>
/// <param name="Outcome">Null while the name is not settled.</param>
/// <param name="KnowledgeId">The knowledge when settled as found or synonym.</param>
/// <param name="Options">The knowledge rows left to choose from when not settled.</param>
/// <param name="Disambiguation">Only disambiguation pages have the name, so the options come from the neighbours instead.</param>
public sealed record FirstLook(ReconciliationOutcome? Outcome, int? KnowledgeId, IReadOnlyList<NameMatch> Options, bool Disambiguation)
{
    /// <summary>True when the first look needs nothing else to decide the name.</summary>
    public bool IsSettled => Outcome is not null;
}
