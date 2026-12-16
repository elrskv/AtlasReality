namespace Atlas.Infrastructure.Readers;

/// <summary>A knowledge found for one of the open names of a batch query, the name given by its place in the list.</summary>
/// <param name="Idx">The place of the name in the list of open names.</param>
/// <param name="KnowledgeId">The knowledge found for it.</param>
internal sealed record IndexedKnowledge(int Idx, int KnowledgeId);
