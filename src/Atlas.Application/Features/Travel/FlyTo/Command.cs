using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.FlyTo;

/// <summary>
/// Scenario 4: a flight to a knowledge. The first entry writes one visit row (decision §52); the flight goes into the trail.
/// </summary>
/// <param name="To">The knowledge number to fly to.</param>
internal sealed record Command(int To) : ICommand<Arrival>;
