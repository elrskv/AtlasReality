namespace Atlas.Application.Features.Travel;

/// <summary>The trail of the current session: a stack of knowledge ids, the top is where the traveller stands.</summary>
internal interface ITrailStore
{
    /// <summary>Reads the trail of the current session; empty before the first flight.</summary>
    /// <param name="ct">Cancels the session load.</param>
    Task<List<int>> LoadAsync(CancellationToken ct);

    /// <summary>Saves the trail; older steps beyond <see cref="TrailStore.MaxLength"/> fall off the bottom.</summary>
    /// <param name="trail">The trail to keep, oldest first.</param>
    /// <param name="ct">Cancels the session commit.</param>
    Task SaveAsync(List<int> trail, CancellationToken ct);
}
