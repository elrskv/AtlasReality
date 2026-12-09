namespace Atlas.Service.Domain.Codes;

/// <summary>Verification step of a description or a claim. Stored as text in snake_case: <c>ai_created</c>, <c>ai_verified</c>, <c>has_source</c>, <c>human_verified</c>.</summary>
public enum Verification
{
    AiCreated,
    AiVerified,
    HasSource,
    HumanVerified,
}
