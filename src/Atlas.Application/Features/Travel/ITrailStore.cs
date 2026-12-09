namespace Atlas.Application.Features.Travel;

/// <summary>The trail of the current session: a stack of knowledge ids, the top is where the traveller stands.</summary>
public interface ITrailStore
{
    /// <summary>Older steps fall off the bottom: the trail of one sitting, not a history.</summary>
    const int MaxLength = 500;

    /// <summary>Reads the trail of the current session; empty before the first flight.</summary>
    /// <param name="ct">Cancels the session load.</param>
    Task<List<int>> LoadAsync(CancellationToken ct);

    /// <summary>Saves the trail as given; the caller keeps it within <see cref="MaxLength"/> (<see cref="TrailView.Trim"/>).</summary>
    /// <param name="trail">The trail to keep, oldest first.</param>
    /// <param name="ct">Cancels the session commit.</param>
    Task SaveAsync(List<int> trail, CancellationToken ct);
}
