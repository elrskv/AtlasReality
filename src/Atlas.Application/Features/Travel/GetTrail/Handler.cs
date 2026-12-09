using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.GetTrail;

internal sealed class Handler(ITrailStore store) : IQueryHandler<Query, TrailView>
{
    public async Task<TrailView> Handle(Query query, CancellationToken ct) => TrailStore.View(await store.LoadAsync(ct));
}
