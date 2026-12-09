namespace Atlas.Application.Features.Travel;

/// <summary>Where the traveller stands and where they came from; both null before the first flight.</summary>
/// <param name="StandingAt">The knowledge the traveller stands on.</param>
/// <param name="CameFrom">The knowledge before it in the trail.</param>
/// <example>
/// { "standingAt": 48211, "cameFrom": 12034 }
/// </example>
public sealed record TrailView(int? StandingAt, int? CameFrom)
{
    /// <summary>
    /// Pure: drops the oldest steps beyond <see cref="ITrailStore.MaxLength"/>; the top, where the traveller stands, stays.
    /// </summary>
    /// <param name="trail">The trail, oldest first; changed in place.</param>
    public static void Trim(List<int> trail)
    {
        if (trail.Count > ITrailStore.MaxLength)
        {
            trail.RemoveRange(0, trail.Count - ITrailStore.MaxLength);
        }
    }

    /// <summary>Pure: the two top steps of a trail as the client sees them.</summary>
    /// <param name="trail">The trail, oldest first.</param>
    public static TrailView Of(IReadOnlyList<int> trail)
    {
        return new(
            trail.Count > 0 ? trail[^1] : null,
            trail.Count > 1 ? trail[^2] : null);
    }
}
