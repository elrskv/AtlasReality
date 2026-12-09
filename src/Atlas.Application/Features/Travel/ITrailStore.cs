namespace Atlas.Application.Features.Travel;

/// <summary>The trail of the current session: a stack of knowledge ids, the top is where the traveller stands.</summary>
internal interface ITrailStore
{
    Task<List<int>> LoadAsync(CancellationToken ct);

    /// <summary>Saves the trail; older steps beyond <see cref="TrailStore.MaxLength"/> fall off the bottom.</summary>
    Task SaveAsync(List<int> trail, CancellationToken ct);
}
