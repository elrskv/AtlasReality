using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel.GoBack;

/// <summary>Handler of <see cref="Command"/>: pops the top of the session trail and reads the star behind it.</summary>
internal sealed class Handler(IKnowledgeReader reader, ITrailStore store) : ICommandHandler<Command, Arrival>
{
    /// <summary>Takes one step back.</summary>
    /// <param name="command">No parameters.</param>
    /// <param name="ct">Cancels the work.</param>
    /// <exception cref="NothingBehindException">The trail has fewer than two steps.</exception>
    public async Task<Arrival> Handle(Command command, CancellationToken ct)
    {
        List<int> trail = await store.LoadAsync(ct);
        // Below two steps there is no star behind the one we stand on.
        if (trail.Count < 2)
        {
            throw new NothingBehindException("Позади ничего нет.");
        }

        trail.RemoveAt(trail.Count - 1);
        await store.SaveAsync(trail, ct);
        // The star behind always exists: knowledge is never deleted, only merged, and the reader follows the merge.
        KnowledgeView knowledge = await reader.ReadAsync(trail[^1], ct)
            ?? throw new InvalidOperationException($"Knowledge {trail[^1]} from the trail is gone.");
        return new Arrival(TrailStore.View(trail), knowledge, false);
    }
}
