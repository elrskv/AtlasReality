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
