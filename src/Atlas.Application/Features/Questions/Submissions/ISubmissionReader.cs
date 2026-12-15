namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// Finds the question written with a number of submission. It reads the primary database, never the reading entrance of ADR 0002: that
/// one is meant for a replica, and what a retry gets must not lag behind the write (spec B001, clarification 17).
/// </summary>
public interface ISubmissionReader
{
    /// <summary>The question written with this number, or null when no question has it.</summary>
    /// <param name="id">The number of the submission.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct);

    /// <summary>
    /// How the transaction ended: after a lost confirmation of COMMIT this tells a commit that is still finishing from one that never
    /// happened (ADR 0010, addendum 3, item 1).
    /// </summary>
    /// <param name="transactionId">The id of the transaction on the server, from <c>CommitOutcomeUnknownException</c>.</param>
    /// <param name="ct">Cancels the read.</param>
    Task<CommitState> StatusAsync(long transactionId, CancellationToken ct);
}
