namespace Atlas.Application.Features.Sky;

/// <summary>
/// Everything the sky draws on entry: constellations of asked questions, their stars and the visited ones, where the traveller stands.
/// </summary>
/// <param name="Constellations">By the time of the question, oldest first: the last one is the question asked last.</param>
/// <param name="Stars">Stars of the routes and the visited ones, each once, by number.</param>
/// <param name="StandingAt">The star the traveller stands on; null before the first flight of the session.</param>
public sealed record SkySnapshot(IReadOnlyList<ConstellationInfo> Constellations, IReadOnlyList<StarInfo> Stars, int? StandingAt);
