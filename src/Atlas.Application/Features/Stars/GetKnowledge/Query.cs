using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

/// <summary>Scenario 3: a knowledge with its kind, areas, article start, ways, fog and card.</summary>
/// <param name="Id">The knowledge number.</param>
internal sealed record Query(int Id) : IQuery<KnowledgeView>;
