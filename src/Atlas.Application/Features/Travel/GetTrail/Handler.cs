using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.GetTrail;

/// <summary>Handler of <see cref="Query"/>: the trail lives in the session, so nothing is read from the database.</summary>
internal sealed class Handler(ITrailStore store) : IQueryHandler<Query, TrailView>
{
    /// <summary>Returns the top of the trail.</summary>
    /// <param name="query">No parameters.</param>
    /// <param name="ct">Cancels the session load.</param>
    public async Task<TrailView> Handle(Query query, CancellationToken ct) => TrailStore.View(await store.LoadAsync(ct));
}
