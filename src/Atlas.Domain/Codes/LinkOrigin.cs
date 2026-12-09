namespace Atlas.Domain.Codes;

/// <summary>Whether the article has the link the AI chose. Stored as text in snake_case: <c>article</c>, <c>ai</c>, <c>both</c>.</summary>
public enum LinkOrigin
{
    /// <summary>The article links to the target and the AI kept the link.</summary>
    Article,
    /// <summary>Only the AI proposed the link.</summary>
    Ai,
    /// <summary>Both the article and the AI have the link.</summary>
    Both,
}
