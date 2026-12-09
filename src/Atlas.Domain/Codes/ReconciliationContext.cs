namespace Atlas.Domain.Codes;

/// <summary>
/// Where in generated text a name was found. Stored as text in snake_case: <c>description</c>, <c>link</c>, <c>route</c>.
/// </summary>
public enum ReconciliationContext
{
    /// <summary>The name stood in a description text.</summary>
    Description,
    /// <summary>The name stood in a link chosen for a card.</summary>
    Link,
    /// <summary>The name stood in the route that answers a question.</summary>
    Route,
}
