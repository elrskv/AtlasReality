using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Travel.FlyTo;

/// <summary>
/// Scenario 4: a flight to a knowledge. The first entry writes one visit row (decision §52); the flight goes into the trail.
/// </summary>
/// <param name="To">The knowledge number to fly to.</param>
public sealed record Command(int To) : ICommand<Arrival>;

/// <summary>
/// Handler of <see cref="Command"/>: the first entry into a star writes one visit row, every flight goes into the session trail.
/// </summary>
internal sealed class Handler(IKnowledgeReader reader, ITrailStore store, ITrailLock trailLock, IVisitWriter visits,
    IWriteTransactions transactions)
    : ICommandHandler<Command, Arrival>
{
    /// <summary>Flies to the knowledge.</summary>
    /// <param name="command">Where to fly.</param>
    /// <param name="ct">Cancels the work.</param>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    public async Task<Arrival> Handle(Command command, CancellationToken ct)
    {
        // A merged knowledge is read as the one it was merged into: the trail keeps that one.
        if (await reader.ReadAsync(command.To, ct) is not { } knowledge)
        {
            throw new NotFoundException(MessageKey.KnowledgeMissing.With(command.To));
        }

        // From reading the trail to writing it no other flight of this session passes (clarification 25).
        using IDisposable queue = await trailLock.EnterAsync(ct);
        // The trail is in the session, not in the database (section 52); its top is the star the flight starts from.
        List<int> trail = await store.LoadAsync(ct);
        int? from = trail.Count > 0 ? trail[^1] : null;
        // One row per star (decision §52), decided by the unique index: two flights at once to a new star insert together and exactly one
        // of them writes the row. The transaction is there for the dry run: raw SQL is not seen by the interceptor, so the transaction
        // the dry run rolls back must be open before the insert.
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        bool first = await visits.AddFirstAsync(knowledge.Id, from, ct);
        await transaction.CommitAsync(ct);

        // Flying to the star you stand on does not grow the trail.
        if (from != knowledge.Id)
        {
            trail.Add(knowledge.Id);
        }

        TrailView.Trim(trail);
        await store.SaveAsync(trail, ct);
        return new Arrival(TrailView.Of(trail), knowledge, first);
    }
}
