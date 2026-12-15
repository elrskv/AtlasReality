namespace Atlas.Application.Features.Cards;

/// <summary>What the background service takes from the queue: the knowledge and the version it was accepted for.</summary>
/// <param name="KnowledgeId">The knowledge to check.</param>
/// <param name="DescriptionId">The version of the description a place of the daily cap was taken for.</param>
public readonly record struct VerificationTicket(int KnowledgeId, int DescriptionId);
