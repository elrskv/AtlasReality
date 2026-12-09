namespace Atlas.Service.Features.Sky;

/// <summary>Everything the sky draws on entry: constellations of asked questions, their stars and the visited ones, where the traveller stands.</summary>
public sealed record SkySnapshot(IReadOnlyList<ConstellationInfo> Constellations, IReadOnlyList<StarInfo> Stars, int? StandingAt);
