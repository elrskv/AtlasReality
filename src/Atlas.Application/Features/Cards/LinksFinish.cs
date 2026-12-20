using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The end of the write of proposed links (plan B004, steps 10-11): the answer read in the writing transaction, the commit under the
/// deadline and the outcome of a lost confirmation told by the status of the transaction. The caller holds the lock of the knowledge
/// the whole time, also while the outcome is waited for.
/// </summary>
internal sealed class LinksFinish(IWrittenKnowledgeReader written, ICommitOutcome outcome, WriteMode mode)
{
    /// <summary>Reads the answer and commits; a commit whose confirmation is lost is settled by the status of its transaction.</summary>
    /// <param name="id">The knowledge.</param>
    /// <param name="transaction">The write transaction that holds the rows of <paramref name="attached"/>, already saved.</param>
    /// <param name="attached">The rows that were written.</param>
    /// <param name="ct">The token of the limit of the whole write; cancels the reading and the work before COMMIT, not COMMIT.</param>
    /// <param name="stopping">The token of the application stopping; ends the wait for the outcome of a lost commit.</param>
    /// <exception cref="CommitOutcomeUnknownException">The outcome is unknown and the rows are not stored.</exception>
    public async Task<WrittenKnowledgeView> FinishAsync(
        int id, IWriteTransaction transaction, AttachedLinks attached, CancellationToken ct, CancellationToken stopping)
    {
        // The call of the links is not among the cards the median of the pace is taken from, so nothing is left out of the reading.
        KnowledgeView read = await written.ReadAsync(id, exceptGeneration: null, ct);
        IReadOnlySet<int> rolledBack = mode.IsDry ? new HashSet<int>(attached.Created.Select(k => k.Id)) : new HashSet<int>();
        WrittenKnowledgeView view = WrittenKnowledge.From(read, mode.IsDry, rolledBack);
        try
        {
            // With the token of the deadline: it holds until COMMIT is sent; COMMIT, once sent, is not cancelled.
            await transaction.CommitAsync(ct);
        }
        catch (CommitOutcomeUnknownException unknown)
        {
            // The transaction goes first: one that is not finished never becomes "aborted", and the status read would wait for itself.
            await transaction.DisposeAsync();
            if (!await outcome.GenerationWrittenAsync(attached.Generation.Id, unknown.TransactionId, stopping))
            {
                throw;
            }
        }

        return view;
    }
}
