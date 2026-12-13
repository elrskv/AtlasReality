using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Questions.Submissions;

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
}

/// <summary>The lock of the numbers with a hook when a request lets its number go.</summary>
internal sealed class LockSpy(ISubmissionLock inner, GateHooks hooks) : ISubmissionLock
{
    public SubmissionAttempt TryEnter(Guid id)
    {
        SubmissionAttempt attempt = inner.TryEnter(id);
        return attempt.Lease is null ? attempt : attempt with { Lease = new LeaseSpy(attempt.Lease, hooks) };
    }

    public SubmissionHold? Peek(Guid id) => inner.Peek(id);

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
internal sealed class TransactionsSpy(IWriteTransactions inner, GateHooks hooks) : IWriteTransactions
{
    public async Task<IWriteTransaction> BeginAsync(CancellationToken ct)
    {
        if (hooks.BeforeBegin is { } before)
        {
            await before();
        }

        return new TransactionSpy(await inner.BeginAsync(ct), hooks);
    }

    private sealed class TransactionSpy(IWriteTransaction inner, GateHooks hooks) : IWriteTransaction
    {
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
            if (hooks.BeforeCommit is { } before)
            {
                await before(ct);
            }

            switch (hooks.Commit)
            {
                case CommitMode.LoseConfirmation:
                    await inner.CommitAsync(ct);
                    throw new CommitOutcomeUnknownException(new IOException("The connection was lost while the commit was confirmed."));
                case CommitMode.FailBeforeCommit:
                    throw new CommitOutcomeUnknownException(new IOException("The connection was lost before the commit was made."));
                default:
                    await inner.CommitAsync(ct);
                    break;
            }
        }

        public ValueTask DisposeAsync() => inner.DisposeAsync();
    }
}

/// <summary>Calls <see cref="GateHooks.AfterSave"/> once rows are written by <c>SaveChanges</c>, before anything is committed.</summary>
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
