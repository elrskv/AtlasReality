using Atlas.Application.Common.Persistence;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Tests.Platform;

/// <summary>What the write transaction does with a commit that fails (spec B001 1.3, clarification 17), without a database.</summary>
public sealed class WriteTransactionTests
{
    [Fact]
    public async Task A_cancelled_commit_is_a_cancellation_not_an_unknown_outcome()
    {
        var transaction = new FailingTransaction(new OperationCanceledException());
        await using var write = new WriteTransaction(null!, transaction, _ => Task.FromResult(42L));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => write.CommitAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Any_other_failure_of_the_commit_is_an_unknown_outcome_with_the_failure_inside()
    {
        var failure = new IOException("connection lost at COMMIT");
        await using var write = new WriteTransaction(null!, new FailingTransaction(failure), _ => Task.FromResult(42L));

        CommitOutcomeUnknownException thrown = await Assert.ThrowsAsync<CommitOutcomeUnknownException>(
            () => write.CommitAsync(TestContext.Current.CancellationToken));

        Assert.Same(failure, thrown.InnerException);
        // The id read before COMMIT goes with it: the caller asks the server how that transaction ended.
        Assert.Equal(42L, thrown.TransactionId);
    }

    private sealed class FailingTransaction(Exception failure) : IDbContextTransaction
    {
        public Guid TransactionId { get; } = Guid.NewGuid();

        public void Commit() => throw failure;

        public Task CommitAsync(CancellationToken cancellationToken = default) => Task.FromException(failure);

        public void Rollback()
        {
        }

        public Task RollbackAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;

        public void Dispose()
        {
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
