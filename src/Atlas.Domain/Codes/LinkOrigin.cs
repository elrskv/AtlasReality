namespace Atlas.Service.Domain.Codes;

/// <summary>Whether the article has the link the AI chose. Stored as text in snake_case: <c>article</c>, <c>ai</c>, <c>both</c>.</summary>
public enum LinkOrigin
{
    Article,
    Ai,
    Both,
}
