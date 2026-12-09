namespace Atlas.Service.Domain.Reconciling;

/// <summary>How close an option is to the route: links with the neighbours both ways, then the length of its article.</summary>
public sealed record NameScore(int KnowledgeId, int Links, int TextBytes);
