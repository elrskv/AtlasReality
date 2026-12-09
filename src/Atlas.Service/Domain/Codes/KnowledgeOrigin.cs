namespace Atlas.Service.Domain.Codes;

/// <summary>Where a knowledge came from. Stored as text in snake_case: <c>wikipedia</c>, <c>ai</c>, <c>author</c>.</summary>
public enum KnowledgeOrigin
{
    Wikipedia,
    Ai,
    Author,
}
