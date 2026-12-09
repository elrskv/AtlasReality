namespace Atlas.Application.Features.Travel;

/// <summary>Where the traveller stands and where they came from; both null before the first flight.</summary>
/// <param name="StandingAt">The knowledge the traveller stands on.</param>
/// <param name="CameFrom">The knowledge before it in the trail.</param>
/// <example>
/// { "standingAt": 48211, "cameFrom": 12034 }
/// </example>
public sealed record TrailView(int? StandingAt, int? CameFrom);
