namespace Atlas.Application.Common.Persistence;

/// <summary>
/// A transaction a handler needs for more than one statement (a lock, then a write). In a dry run it is the one the dry
/// run rolls back, and <see cref="IWriteTransaction.CommitAsync"/> does nothing: the handler may call it either way.
/// </summary>
public interface IWriteTransactions
{
    /// <summary>Opens the write transaction of this request; in a dry run, the one the dry run will roll back.</summary>
    Task<IWriteTransaction> BeginAsync(CancellationToken ct);
}

/// <summary>One write transaction; disposed without a commit it is rolled back.</summary>
public interface IWriteTransaction : IAsyncDisposable
{
    /// <summary>
    /// A transaction-level advisory lock on (<paramref name="kind"/>, <paramref name="key"/>), held until the end of the transaction.
    /// </summary>
    /// <param name="kind">
    /// Lock family: 1 visits (one first entry per knowledge), 3 suggestions (one answer per suggested question); 2 is used by test runs.
    /// </param>
    /// <param name="key">What is locked within the family: the knowledge or the question id.</param>
    /// <param name="ct">Cancels the wait for the lock.</param>
    Task LockAsync(int kind, int key, CancellationToken ct);

    /// <summary>Commits the transaction; does nothing in a dry run, where the dry run rolls it back.</summary>
    Task CommitAsync(CancellationToken ct);
}
