namespace Atlas.Domain.Codes;

/// <summary>Who picked the knowledge for an ambiguous name. Stored as text in snake_case: <c>ai</c>, <c>author</c>.</summary>
public enum ResolvedBy
{
    /// <summary>The rule or the AI picked the knowledge.</summary>
    Ai,
    /// <summary>The author picked the knowledge.</summary>
    Author,
}
