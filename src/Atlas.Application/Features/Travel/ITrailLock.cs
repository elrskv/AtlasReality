namespace Atlas.Application.Features.Travel;

/// <summary>
/// The queue of one session: two flights or steps back of the same session do not overlap, so that the second reads the trail the
/// first has written (spec B001, clarification 25).
/// </summary>
public interface ITrailLock
{
    /// <summary>
    /// Waits for the previous request of the session to leave; disposing the result lets the next one in. A request that does not
    /// belong to a session yet has no rival and enters at once.
    /// </summary>
    /// <param name="ct">Cancels the wait.</param>
    Task<IDisposable> EnterAsync(CancellationToken ct);
}
