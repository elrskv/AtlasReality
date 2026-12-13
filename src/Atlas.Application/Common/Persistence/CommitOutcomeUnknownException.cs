namespace Atlas.Application.Common.Persistence;

/// <summary>
/// The commit of a write transaction failed in a way that does not say whether the rows were stored: the confirmation may have been lost
/// on the connection (spec B001, clarification 17). Whoever holds a number of submission asks the database how the transaction ended
/// (ADR 0010, addendum 3, item 1).
/// </summary>
/// <param name="transactionId">
/// The id of the transaction on the server (<c>pg_current_xact_id()</c>), read before COMMIT was sent; null when COMMIT was never sent,
/// so nothing can have been stored.
/// </param>
/// <param name="inner">What the database driver reported.</param>
public sealed class CommitOutcomeUnknownException(long? transactionId, Exception inner)
    : Exception("The outcome of the commit is unknown: the confirmation was lost or the commit failed.", inner)
{
    /// <summary>The id of the transaction on the server; null when COMMIT was never sent.</summary>
    public long? TransactionId { get; } = transactionId;
}
