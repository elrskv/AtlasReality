using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The end of a write of a card and of a "more", the same for both (plan B003, steps 10-14 of the card): the place in the daily cap, the
/// answer read in the writing transaction, the limit, the commit with the outcome of a lost confirmation, the queue.
/// </summary>
internal sealed class CardFinish(
    IVerificationBudget budget,
    ICheckBoard board,
    IWrittenKnowledgeReader written,
    ICommitOutcome outcome,
    WriteMode mode)
{
    /// <summary>Reads the answer, commits and, when the card is written for good, puts it in the queue of the checks.</summary>
    /// <param name="id">The knowledge.</param>
    /// <param name="transaction">The write transaction that holds the rows of <paramref name="attached"/>, already saved.</param>
    /// <param name="attached">The rows that were written.</param>
    /// <param name="ct">The token of the limit of the whole write; cancels the reading, never the commit.</param>
    /// <param name="stopping">The token of the application stopping; ends the wait for the outcome of a lost commit.</param>
    public async Task<WrittenKnowledgeView> FinishAsync(
        int id, IWriteTransaction transaction, AttachedCard attached, CancellationToken ct, CancellationToken stopping)
    {
        int descriptionId = attached.Description.Id;
        WrittenKnowledgeView view = await ReadAnswerAsync(id, attached, ct);
        await CommitAsync(transaction, id, descriptionId, stopping);
        if (mode.IsDry)
        {
            return view;
        }

        // The answer was read before the commit. The state of the check may have moved since: a check that read the new version
        // handed it a place, a place was freed, a new day began. The answer tells the state as it is now - the sky stops asking about
        // a card it was told is deferred.
        CardCheck? check = board.Confirm(id, descriptionId);
        return check is { } now && view.Card is { } card && card.Check != now ? view with { Card = card with { Check = now } } : view;
    }

    // The answer is what the writing transaction sees, so it is the same projection as GET. From this point, until the commit is known,
    // any way out takes the state of the version back: the transaction is rolled back for certain, the commit has not begun.
    private async Task<WrittenKnowledgeView> ReadAnswerAsync(int id, AttachedCard attached, CancellationToken ct)
    {
        int descriptionId = attached.Description.Id;
        try
        {
            if (!mode.IsDry)
            {
                await budget.ReserveAsync(id, descriptionId, ct);
            }

            KnowledgeView read = await written.ReadAsync(id, mode.IsDry ? attached.Generation.Id : null, ct);
            IReadOnlySet<int> rolledBack = mode.IsDry ? new HashSet<int>(attached.Created.Select(k => k.Id)) : new HashSet<int>();
            WrittenKnowledgeView view = WrittenKnowledge.From(read, mode.IsDry, rolledBack);
            // The last point where the limit may still cancel the write (inside the guard, so the place is given back);
            // the commit that has begun is never cancelled.
            ct.ThrowIfCancellationRequested();
            return view;
        }
        catch
        {
            board.Withdraw(id, descriptionId);
            throw;
        }
    }

    // A lost confirmation is not a failure: the primary database is asked, and a card that it has is a stored card. When it has not,
    // or cannot say, the state goes and the request fails.
    // Every way out without a known commit ends the reservation of the version, also a commit that was never sent (the number of the
    // transaction could not be read): a version left reserved would hold the checks of its knowledge out of the queue.
    private async Task CommitAsync(IWriteTransaction transaction, int id, int descriptionId, CancellationToken stopping)
    {
        try
        {
            try
            {
                await transaction.CommitAsync(CancellationToken.None);
            }
            catch (CommitOutcomeUnknownException)
            {
                if (!await outcome.DescriptionExistsAsync(descriptionId, stopping))
                {
                    throw;
                }
            }
        }
        catch
        {
            board.Withdraw(id, descriptionId);
            throw;
        }
    }
}
