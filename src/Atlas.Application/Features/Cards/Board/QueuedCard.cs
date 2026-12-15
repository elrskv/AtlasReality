namespace Atlas.Application.Features.Cards.Board;

/// <summary>A card of the service as a rescan sees it: the knowledge and the version of its current description.</summary>
/// <param name="KnowledgeId">The knowledge.</param>
/// <param name="DescriptionId">The current version of its description.</param>
internal readonly record struct QueuedCard(int KnowledgeId, int DescriptionId);
