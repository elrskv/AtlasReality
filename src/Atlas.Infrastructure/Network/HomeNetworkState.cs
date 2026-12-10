namespace Atlas.Infrastructure.Network;

/// <summary>The state of the home network (see <see cref="IHomeNetworkState"/>); time comes from <see cref="TimeProvider"/>.</summary>
public sealed class HomeNetworkState : IHomeNetworkState
{
    /// <summary>How long a confirmation holds: three periods of the watch.</summary>
    public static readonly TimeSpan Staleness = TimeSpan.FromSeconds(15);

    private const long Never = long.MinValue;

    private readonly TimeProvider _time;

    private long _confirmedAt;

    /// <summary>The state; confirmed from the start when the plan has a home address (the planner has just confirmed it).</summary>
    /// <param name="time">The clock.</param>
    /// <param name="confirmedAtStart">True when the service starts with a home address.</param>
    public HomeNetworkState(TimeProvider time, bool confirmedAtStart)
    {
        _time = time;
        _confirmedAt = confirmedAtStart ? time.GetTimestamp() : Never;
    }

    /// <inheritdoc />
    public bool IsConfirmed
    {
        get
        {
            // The monotonic timestamp, not the wall clock: a step of the clock (a sync, a change of the time zone) neither closes the
            // access nor keeps an old confirmation alive.
            long at = Interlocked.Read(ref _confirmedAt);
            return at != Never && _time.GetElapsedTime(at) <= Staleness;
        }
    }

    /// <inheritdoc />
    public void Confirm() => Interlocked.Exchange(ref _confirmedAt, _time.GetTimestamp());

    /// <inheritdoc />
    public void Revoke() => Interlocked.Exchange(ref _confirmedAt, Never);
}
