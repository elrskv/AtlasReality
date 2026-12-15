namespace Atlas.Application.Common.Persistence;

/// <summary>One write transaction; disposed without a commit it is rolled back.</summary>
public interface IWriteTransaction : IAsyncDisposable
{
    /// <summary>
    /// A transaction-level advisory lock on (<paramref name="kind"/>, <paramref name="key"/>), held until the end of the transaction.
    /// </summary>
    /// <param name="kind">
    /// Lock family: 1 is free, 2 is used by test runs, 3 suggestions (one answer per suggested question), 4 new names (one new
    /// knowledge per normal form of a name), 5 link kinds (one kind per family and wording, case ignored).
    /// </param>
    /// <param name="key">What is locked within the family: the question id or the key of a name.</param>
    /// <param name="ct">Cancels the wait for the lock.</param>
    Task LockAsync(int kind, int key, CancellationToken ct);

    /// <summary>
    /// Takes the advisory locks (<paramref name="kind"/>, key) for every key, one statement after another in the order given, in one
    /// command; they are held until the end of the transaction. The caller passes the keys in ascending order, so two transactions that
    /// need several of the same locks never wait for each other in a circle (spec B001, clarification 24).
    /// </summary>
    /// <param name="kind">Lock family, as in <see cref="LockAsync"/>.</param>
    /// <param name="keys">What is locked within the family, in the order to take.</param>
    /// <param name="ct">Cancels the wait for the locks.</param>
    Task LockAllAsync(int kind, IReadOnlyList<int> keys, CancellationToken ct);

    /// <summary>Commits the transaction; does nothing in a dry run, where the dry run rolls it back.</summary>
    /// <param name="ct">
    /// Cancels the work before COMMIT (the read of the transaction id); COMMIT, once sent, is never cancelled: an abandoned commit has an
    /// outcome nobody knows.
    /// </param>
    /// <exception cref="CommitOutcomeUnknownException">The commit failed and it is not known whether the rows were stored.</exception>
    Task CommitAsync(CancellationToken ct);
}
