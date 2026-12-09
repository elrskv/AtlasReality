namespace Atlas.Domain.Codes;

/// <summary>Where a knowledge came from. Stored as text in snake_case: <c>wikipedia</c>, <c>ai</c>, <c>author</c>.</summary>
public enum KnowledgeOrigin
{
    /// <summary>Came from the Wikipedia dump.</summary>
    Wikipedia,
    /// <summary>Created because the AI named it and the base had no such knowledge.</summary>
    Ai,
    /// <summary>Added by the author.</summary>
    Author,
}
