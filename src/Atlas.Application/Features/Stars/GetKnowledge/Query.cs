using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

/// <summary>Scenario 3: a knowledge with its kind, areas, article start, ways, fog and card.</summary>
internal sealed record Query(int Id) : IQuery<KnowledgeView>;
