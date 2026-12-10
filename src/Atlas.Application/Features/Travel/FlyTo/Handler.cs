using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Travel.FlyTo;

/// <summary>
/// Handler of <see cref="Command"/>: the first entry into a star writes one visit row, every flight goes into the session trail.
/// </summary>
internal sealed class Handler(IKnowledgeReader reader, ITrailStore store, IAtlasDb db, IWriteTransactions transactions)
    : ICommandHandler<Command, Arrival>
{
    /// <summary>First key of the advisory lock on the visit of one knowledge (the second is the knowledge).</summary>
    private const int VisitLock = 1;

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

        // The trail is in the session, not in the database (section 52); its top is the star the flight starts from.
        List<int> trail = await store.LoadAsync(ct);
        int? from = trail.Count > 0 ? trail[^1] : null;
        // One row per star (decision §52) without a unique index in the schema: two flights at once wait for each other
        // on a lock of this knowledge, and the second sees the row of the first.
        await using IWriteTransaction transaction = await transactions.BeginAsync(ct);
        await transaction.LockAsync(VisitLock, knowledge.Id, ct);
        // Read under the lock: this is what makes "first entry" true for exactly one of two simultaneous flights.
        bool first = !await db.Visits.AnyAsync(v => v.KnowledgeId == knowledge.Id, ct);
        if (first)
        {
            // The flight "went along a link" only if a live link of the card joins the two stars; a flight along a candidate has none.
            int? via = from is null
                ? null
                : await db.Links
                    .Where(l => l.FromId == from && l.ToId == knowledge.Id && l.RetiredAt == null)
                    .Select(l => (int?)l.Id)
                    .FirstOrDefaultAsync(ct);
            db.Visits.Add(new Visit { KnowledgeId = knowledge.Id, FromKnowledgeId = from, ViaLinkId = via });
            await db.SaveChangesAsync(ct);
        }
        // Commit before the session write: the lock is released as early as possible. In a dry run this does nothing and the dry run rolls
        // back.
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
