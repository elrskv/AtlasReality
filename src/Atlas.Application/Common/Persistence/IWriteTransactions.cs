namespace Atlas.Application.Common.Persistence;

/// <summary>
/// A transaction a handler needs for more than one statement (a lock, then a write). In a dry run it is the one the dry
/// run rolls back, and <see cref="IWriteTransaction.CommitAsync"/> does nothing: the handler may call it either way.
/// </summary>
public interface IWriteTransactions
{
    Task<IWriteTransaction> BeginAsync(CancellationToken ct);
}

/// <summary>One write transaction; disposed without a commit it is rolled back.</summary>
public interface IWriteTransaction : IAsyncDisposable
{
    /// <summary>A transaction-level advisory lock on (<paramref name="kind"/>, <paramref name="key"/>), held until the end of the transaction.</summary>
    Task LockAsync(int kind, int key, CancellationToken ct);

    Task CommitAsync(CancellationToken ct);
}
