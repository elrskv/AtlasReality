using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.FlyTo;

/// <summary>
/// Scenario 4: a flight to a knowledge. The first entry writes one visit row (decision §52); the flight goes into the trail.
/// </summary>
internal sealed record Command(int To) : ICommand<Arrival>;
