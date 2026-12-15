using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards.Board;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Cards.RequestVerification;

/// <summary>"Check the card again" (spec B003, UC-4): the card of a knowledge is put in the queue of the checks.</summary>
/// <param name="Id">The knowledge number; a merged knowledge is the one it went into.</param>
public sealed record Command(int Id) : ICommand<VerificationRequested>;

/// <summary>
/// Handler of <see cref="Command"/> (plan B003, "RequestVerification.Handler"). The order of the answers: an instance or a request that
/// does not write, no such knowledge, no card, a card that is checked, then one step of the board: already waiting, no room, or a place
/// taken and the card queued. It asks no one: the background service takes the card from the queue.
/// </summary>
internal sealed class Handler(IAtlasDb db, IVerificationBudget budget, WriteMode mode) : ICommandHandler<Command, VerificationRequested>
{
    /// <summary>The longest chain of merges that is followed (the reading of a knowledge has the same bound).</summary>
    private const int MaxMergeHops = 8;

    /// <summary>Puts the card in the queue of the checks.</summary>
    /// <param name="command">Which knowledge.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <exception cref="VerificationOffException">The instance cannot write, or the request is a dry run.</exception>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="CardMissingException">The knowledge has no card.</exception>
    /// <exception cref="VerificationCapException">The daily cap of the checks has no room.</exception>
    public async Task<VerificationRequested> Handle(Command command, CancellationToken ct)
    {
        // A dry run would have nothing to put in the queue, and an instance that cannot write has no one to take it.
        if (mode.IsDry)
        {
            throw new VerificationOffException();
        }

        int id = await FollowMergesAsync(command.Id, ct);
        // Read until the board decides: its answer is the authority. "Stale" means the board knows a committed version newer than the
        // one read, or forgot a knowledge after the read (a check may have replaced the version and left nothing on the board), so the
        // next read sees that version or a later one - the version read only grows, and a version that is checked ends the loop with
        // 200 before the board is asked.
        while (true)
        {
            long seen = budget.Mark;
            var current = await db.Descriptions
                .AsNoTracking()
                .Where(d => d.KnowledgeId == id && d.IsCurrent)
                .OrderByDescending(d => d.Id)
                .Select(d => new { d.Id, d.Verification })
                .FirstOrDefaultAsync(ct) ?? throw new CardMissingException();
            if (current.Verification == Verification.AiVerified)
            {
                return VerificationRequested.AlreadyVerified;
            }

            RequestOutcome outcome = await budget.RequestAsync(id, current.Id, seen, ct);
            if (outcome == RequestOutcome.NoRoom)
            {
                throw new VerificationCapException();
            }

            // A newer version was confirmed after the read: it is not queued by this call, so the current version is read and decided
            // again (it may be deferred, and then the answer is the cap, not "queued").
            if (outcome != RequestOutcome.Stale)
            {
                return VerificationRequested.Queued;
            }
        }
    }

    private async Task<int> FollowMergesAsync(int id, CancellationToken ct)
    {
        int? current = id;
        int found = 0;
        for (int hop = 0; hop <= MaxMergeHops; hop++)
        {
            var row = await db.Knowledge
                .AsNoTracking()
                .Where(k => k.Id == current)
                .Select(k => new { k.Id, k.MergedIntoId })
                .SingleOrDefaultAsync(ct);
            if (row is null)
            {
                return found == 0 ? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id)) : found;
            }

            found = row.Id;
            if (row.MergedIntoId is not { } into)
            {
                return found;
            }

            current = into;
        }

        return found;
    }
}
