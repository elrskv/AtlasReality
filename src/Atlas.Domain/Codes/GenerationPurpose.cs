namespace Atlas.Service.Domain.Codes;

/// <summary>What an AI call was for. Stored as text in snake_case: <c>card</c>, <c>verify</c>, <c>route</c>.</summary>
public enum GenerationPurpose
{
    Card,
    Verify,
    Route,
}
