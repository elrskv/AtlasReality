using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel.GoBack;

/// <summary>A step back along the trail. Nothing behind - 409 <c>nothing-behind</c>. Writes nothing to the database.</summary>
public sealed record Command : ICommand<Arrival>;

/// <summary>Handler of <see cref="Command"/>: pops the top of the session trail and reads the star behind it.</summary>
internal sealed class Handler(IKnowledgeReader reader, ITrailStore store, ITrailLock trailLock) : ICommandHandler<Command, Arrival>
{
    /// <summary>Takes one step back.</summary>
    /// <param name="command">No parameters.</param>
    /// <param name="ct">Cancels the work.</param>
    /// <exception cref="NothingBehindException">The trail has fewer than two steps.</exception>
    public async Task<Arrival> Handle(Command command, CancellationToken ct)
    {
        // From reading the trail to writing it no other request of this session passes (clarification 25).
        using IDisposable queue = await trailLock.EnterAsync(ct);
        List<int> trail = await store.LoadAsync(ct);
        // Below two steps there is no star behind the one we stand on.
        if (trail.Count < 2)
        {
            throw new NothingBehindException();
        }

        trail.RemoveAt(trail.Count - 1);
        await store.SaveAsync(trail, ct);
        // The star behind always exists: knowledge is never deleted, only merged, and the reader follows the merge.
        KnowledgeView knowledge = await reader.ReadAsync(trail[^1], ct)
            ?? throw new InvalidOperationException($"Knowledge {trail[^1]} from the trail is gone.");
        return new Arrival(TrailView.Of(trail), knowledge, false);
    }
}
