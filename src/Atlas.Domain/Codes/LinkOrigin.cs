namespace Atlas.Domain.Codes;

/// <summary>Whether the article has the link the AI chose. Stored as text in snake_case: <c>article</c>, <c>ai</c>, <c>both</c>.</summary>
public enum LinkOrigin
{
    /// <summary>The AI chose the link from the links of the article.</summary>
    Article,
    /// <summary>Only the AI proposed the link.</summary>
    Ai,
    /// <summary>The AI named the link on its own, and the article has it too.</summary>
    Both,
}
