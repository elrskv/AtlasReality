namespace Atlas.Domain.Codes;

// style: long-line — copied verbatim into openapi/v1.json
/// <summary>Verification step of a description or a claim. Stored as text in snake_case: <c>ai_created</c>, <c>ai_verified</c>, <c>has_source</c>, <c>human_verified</c>.</summary>
public enum Verification
{
    /// <summary>Written by the AI, not yet checked.</summary>
    AiCreated,
    /// <summary>Checked by a second AI pass.</summary>
    AiVerified,
    /// <summary>Backed by a source.</summary>
    HasSource,
    /// <summary>Checked by a person.</summary>
    HumanVerified,
}
