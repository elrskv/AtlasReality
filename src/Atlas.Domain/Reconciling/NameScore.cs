namespace Atlas.Domain.Reconciling;

/// <summary>How close an option is to the route: links with the neighbours both ways, then the length of its article.</summary>
/// <param name="KnowledgeId">The option being scored.</param>
/// <param name="Links">Links with the neighbours on the route, counted both ways.</param>
/// <param name="TextBytes">Length of its article.</param>
public sealed record NameScore(int KnowledgeId, int Links, int TextBytes);
