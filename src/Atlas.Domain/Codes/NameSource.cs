namespace Atlas.Domain.Codes;

/// <summary>Who gave a name that Wikipedia does not have. Stored as text in snake_case: <c>ai</c>, <c>author</c>.</summary>
public enum NameSource
{
    /// <summary>The AI wrote the name.</summary>
    Ai,
    /// <summary>The author wrote the name.</summary>
    Author,
}
