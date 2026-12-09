using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel;

/// <summary>The answer to a flight or a step back: the trail after it and the knowledge arrived at.</summary>
/// <param name="Trail">Where the traveller stands now and where they came from.</param>
/// <param name="Knowledge">The knowledge arrived at.</param>
/// <param name="FirstVisit">True when this flight is the first entry into the knowledge: the visit row was written now.</param>
public sealed record Arrival(TrailView Trail, KnowledgeView Knowledge, bool FirstVisit);
