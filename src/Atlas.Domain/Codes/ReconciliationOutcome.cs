namespace Atlas.Service.Domain.Codes;

/// <summary>What a name the AI wrote resolved to. Stored as text in snake_case: <c>found</c>, <c>synonym</c>, <c>ambiguous</c>, <c>created</c>.</summary>
public enum ReconciliationOutcome
{
    Found,
    Synonym,
    Ambiguous,
    Created,
}
