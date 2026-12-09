namespace Atlas.Application.Features.Travel;

/// <summary>Where the traveller stands and where they came from; both null before the first flight.</summary>
public sealed record TrailView(int? StandingAt, int? CameFrom);
