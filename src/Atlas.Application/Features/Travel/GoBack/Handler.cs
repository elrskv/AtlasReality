using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel.GoBack;

internal sealed class Handler(IKnowledgeReader reader, ITrailStore store) : ICommandHandler<Command, Result<Arrival>>
{
    public async Task<Result<Arrival>> Handle(Command command, CancellationToken ct)
    {
        var trail = await store.LoadAsync(ct);
        if (trail.Count < 2)
            return new Failure(ProblemCode.NothingBehind, "Позади ничего нет.");

        trail.RemoveAt(trail.Count - 1);
        await store.SaveAsync(trail, ct);
        // The star behind always exists: knowledge is never deleted, only merged, and the reader follows the merge.
        var knowledge = await reader.ReadAsync(trail[^1], ct)
            ?? throw new InvalidOperationException($"Knowledge {trail[^1]} from the trail is gone.");
        return new Arrival(TrailStore.View(trail), knowledge, false);
    }
}
