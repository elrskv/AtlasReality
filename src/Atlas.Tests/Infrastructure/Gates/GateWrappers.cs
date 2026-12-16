using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Infrastructure.Persistence;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The AI of a test: answers from <see cref="GateHooks.Answers"/> or with the recorded route, after the hook of the
/// test.</summary>
internal sealed class ScriptedAi(GateHooks hooks) : IAiGateway
{
    private static readonly string Default = GateHooks.DefaultAnswer();

    public async Task<AiReply> AskAsync(AiRequest request, CancellationToken ct)
    {
        hooks.CountAi(request);
        if (hooks.AiBefore is { } before)
        {
            await before(request, ct);
        }

        string text = hooks.Answer?.Invoke(request) ?? hooks.Answers.GetValueOrDefault(request.ReplayKey, Default);
        return new AiReply("test", text, hooks.Duration?.Invoke(request) ?? 1, "{}");
    }
}

/// <summary>The reader of the number of a submission with a hook after each look.</summary>
internal sealed class ReaderSpy(ISubmissionReader inner, GateHooks hooks) : ISubmissionReader
{
    public async Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct)
    {
        int look = hooks.CountLook(id);
        SubmittedQuestion? found = await inner.FindAsync(id, ct);
        if (hooks.AfterFind is { } after)
        {
            await after(id, look);
        }

        // A query that was cancelled while it ran would not have returned: the token is looked at once the hook has let it go.
        ct.ThrowIfCancellationRequested();
        return found;
    }

    public async Task<CommitState> StatusAsync(long transactionId, CancellationToken ct)
    {
        int look = hooks.CountStatusLook();
        CommitState state = await inner.StatusAsync(transactionId, ct);
        if (hooks.AfterStatus is { } after)
        {
            await after(state, look);
        }

        ct.ThrowIfCancellationRequested();
        return state;
    }
}

/// <summary>The lock of the numbers with a hook when a request lets its number go.</summary>
internal sealed class LockSpy(ISubmissionLock inner, GateHooks hooks) : ISubmissionLock
{
    public SubmissionAttempt TryEnter(Guid id)
    {
        SubmissionAttempt attempt = inner.TryEnter(id);
        return attempt.Lease is null ? attempt : attempt with { Lease = new LeaseSpy(attempt.Lease, hooks) };
    }

    public SubmissionHold? Peek(Guid id)
    {
        SubmissionHold? hold = inner.Peek(id);
        hooks.AfterPeek?.Invoke(id, hold);
        return hold;
    }

    private sealed class LeaseSpy(ISubmissionLease inner, GateHooks hooks) : ISubmissionLease
    {
        public void Execute(string fingerprint) => inner.Execute(fingerprint);

        public void Dispose()
        {
            // Dispose is synchronous: the hook is waited for here, on the thread of the request.
            hooks.BeforeRelease?.Invoke().GetAwaiter().GetResult();
            inner.Dispose();
        }
    }
}

/// <summary>The write transactions of the service with a hook before they open, a record of the batches of locks and a commit that a
/// test may break.</summary>
internal sealed class TransactionsSpy(IWriteTransactions inner, AtlasDbContext db, GateHooks hooks) : IWriteTransactions
{
    public async Task<IWriteTransaction> BeginAsync(CancellationToken ct)
    {
        if (hooks.BeforeBegin is { } before)
        {
            await before();
        }

        return new TransactionSpy(await inner.BeginAsync(ct), db, hooks);
    }

    // The write context of the request is the one the transaction runs on, so its id is read on it, as the product reads it.
    private sealed class TransactionSpy(IWriteTransaction inner, AtlasDbContext db, GateHooks hooks) : IWriteTransaction
    {
        // Thrown instead of committing: disposing rolls the transaction of a finished test back.
        private void ThrowIfStale()
        {
            if (hooks.IsStale)
            {
                throw new InvalidOperationException("The test that started this request has ended: its transaction is rolled back.");
            }
        }

        private Task? _late;

        public Task LockAsync(int kind, int key, CancellationToken ct)
        {
            hooks.LockKinds.Enqueue(kind);
            return inner.LockAsync(kind, key, ct);
        }

        public Task LockAllAsync(int kind, IReadOnlyList<int> keys, CancellationToken ct)
        {
            hooks.LockKinds.Enqueue(kind);
            hooks.LockAlls.Enqueue((kind, [.. keys]));
            return inner.LockAllAsync(kind, keys, ct);
        }

        public async Task CommitAsync(CancellationToken ct)
        {
            ThrowIfStale();
            switch (hooks.Commit)
            {
                case CommitMode.LoseConfirmation:
                {
                    long id = await WriteTransaction.ReadIdAsync(db, ct);
                    await inner.CommitAsync(ct);
                    throw new CommitOutcomeUnknownException(
                        id, new IOException("The connection was lost while the commit was confirmed."));
                }
                case CommitMode.FailBeforeCommit:
                {
                    // COMMIT is never sent: disposing rolls the transaction back, and the server says it aborted.
                    long id = await WriteTransaction.ReadIdAsync(db, ct);
                    throw new CommitOutcomeUnknownException(id, new IOException("The connection was lost before the commit was made."));
                }
                case CommitMode.CommitLate:
                {
                    long id = await WriteTransaction.ReadIdAsync(db, ct);
                    _late = CommitLaterAsync();
                    hooks.LateCommitted = _late;
                    throw new CommitOutcomeUnknownException(
                        id, new IOException("The connection was lost while the commit was still running."));
                }
                default:
                    await inner.CommitAsync(ct);
                    break;
            }
        }

        // The transaction stays open past the end of the handler, which disposes it right after the failure: the late commit disposes
        // it once it is made.
        public ValueTask DisposeAsync() => _late is null ? inner.DisposeAsync() : ValueTask.CompletedTask;

        private async Task CommitLaterAsync()
        {
            try
            {
                await hooks.LateCommit.PassAsync();
                if (!hooks.LateCommitAbandoned && !hooks.IsStale)
                {
                    await inner.CommitAsync(CancellationToken.None);
                }
            }
            finally
            {
                await inner.DisposeAsync();
            }
        }
    }
}

/// <summary>Calls <see cref="GateHooks.AfterSave"/> once rows are written by <c>SaveChanges</c>, before anything is committed.</summary>
/// <summary>
/// Calls <see cref="GateHooks.BeforeCommit"/> when COMMIT is about to be sent on the connection, with the token it is sent with: the point
/// where the commit has begun, after everything the service does before it (the read of the transaction id).
/// </summary>
internal sealed class CommitSpy(GateHooks hooks) : Microsoft.EntityFrameworkCore.Diagnostics.DbTransactionInterceptor
{
    public override async ValueTask<Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult> TransactionCommittingAsync(
        System.Data.Common.DbTransaction transaction,
        Microsoft.EntityFrameworkCore.Diagnostics.TransactionEventData eventData,
        Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult result,
        CancellationToken cancellationToken = default)
    {
        if (hooks.BeforeCommit is { } before)
        {
            await before(cancellationToken);
        }

        // A request held here across the end of its test must not commit after the cleanup: COMMIT is not sent, disposing rolls back.
        if (hooks.IsStale)
        {
            throw new InvalidOperationException("The test that started this request has ended: COMMIT is not sent.");
        }

        return result;
    }
}

internal sealed class SaveSpy(GateHooks hooks) : Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesInterceptor
{
    public override async ValueTask<int> SavedChangesAsync(
        Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default)
    {
        if (hooks.AfterSave is { } after)
        {
            await after();
        }

        return result;
    }
}
