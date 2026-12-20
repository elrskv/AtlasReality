namespace Atlas.Domain.Codes;

/// <summary>What an AI call was for. Stored as text in snake_case: <c>card</c>, <c>verify</c>, <c>route</c>, <c>links</c>.</summary>
public enum GenerationPurpose
{
    /// <summary>Writing the description of a knowledge.</summary>
    Card,
    /// <summary>The second pass that checks a card.</summary>
    Verify,
    /// <summary>Answering a question with a route of knowledge.</summary>
    Route,
    /// <summary>Proposing the links of a knowledge that has none (spec B004).</summary>
    Links,
}
