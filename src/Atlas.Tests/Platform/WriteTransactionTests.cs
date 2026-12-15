using Atlas.Application.Common.Persistence;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Tests.Platform;

/// <summary>What the write transaction does with a commit that fails (spec B001 1.3, clarification 17), without a database.</summary>
public sealed class WriteTransactionTests
{
    // B001, clarification 17: the deadline cancels what has not begun. It runs out while the id is read: a cancellation, COMMIT not sent
    // (GPT's check 20261215-182619-diff.json).
    [Fact]
    public async Task A_deadline_that_runs_out_before_COMMIT_cancels_and_COMMIT_is_not_sent()
    {
        var transaction = new FailingTransaction(new IOException("must not be reached"));
        using var deadline = new CancellationTokenSource();
        await using var write = new WriteTransaction(null!, transaction, ReadIdWhileTheDeadlineRunsOut);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => write.CommitAsync(deadline.Token));

        Assert.Equal(0, transaction.Commits);

        Task<long> ReadIdWhileTheDeadlineRunsOut(CancellationToken _)
        {
            deadline.Cancel();
            return Task.FromResult(42L);
        }
    }

    // The deadline never cuts a commit that has begun: COMMIT is sent without the caller's token.
    [Fact]
    public async Task COMMIT_is_sent_without_the_token_of_the_caller()
    {
        var transaction = new FailingTransaction(new IOException("connection lost at COMMIT"));
        using var deadline = new CancellationTokenSource();
        await using var write = new WriteTransaction(null!, transaction, _ => Task.FromResult(42L));

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => write.CommitAsync(deadline.Token));

        Assert.Equal(1, transaction.Commits);
        Assert.False(transaction.CommitToken.CanBeCanceled);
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

        public int Commits { get; private set; }

        public CancellationToken CommitToken { get; private set; }

        public Task CommitAsync(CancellationToken cancellationToken = default)
        {
            Commits++;
            CommitToken = cancellationToken;
            return Task.FromException(failure);
        }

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
