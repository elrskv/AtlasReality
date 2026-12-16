using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Persistence;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// The step of the pipeline that handles a submitted question (<see cref="ISubmittedCommand"/>), between logging and validation: the
/// deadline of 190 seconds for any question, and for one with a number of submission the recognition of a retry (spec B001,
/// clarifications 17 and 26; ADR 0010). It is an open step with a type check, not two closed ones: the order of closed and open
/// registrations in the container is not promised. Any other request goes straight on.
/// </summary>
internal sealed partial class SubmissionBehavior<TRequest, TResponse>(
    ISubmissionLock locks,
    ISubmissionReader reader,
    IServiceScopeFactory scopes,
    TimeProvider time,
    ILogger<SubmissionBehavior<TRequest, TResponse>> logger) : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    /// <summary>Sets the deadline; with a number of submission, answers a retry from the database or from the lock.</summary>
    /// <param name="request">The command or query being handled.</param>
    /// <param name="next">The rest of the pipeline and the handler.</param>
    /// <param name="cancellationToken">The token of the application stopping (the endpoints pass it, section 60).</param>
    /// <exception cref="AiTimeoutException">The deadline ran out.</exception>
    /// <exception cref="QuestionInProgressException">The same submission is being handled now.</exception>
    /// <exception cref="SubmissionMismatchException">The number is taken by another question.</exception>
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (request is not ISubmittedCommand command)
        {
            return await next(cancellationToken);
        }

        // The deadline starts when the request is accepted. It cancels what is left to do, never a commit that has begun: the handler
        // passes no token to the commit.
        using var deadline = new CancellationTokenSource(QuestionDeadline.Total, time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, deadline.Token);
        try
        {
            // ISubmittedCommand is a command of QuestionView, so TResponse is QuestionView.
            QuestionView view = await HandleAsync(
                command, async token => (QuestionView)(object)(await next(token))!, cancellationToken, linked.Token);
            return (TResponse)(object)view;
        }
        catch (OperationCanceledException) when (deadline.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            // Nothing is written: the handler rolls back. The same code as an AI that did not answer (clarification 26).
            throw new AiTimeoutException();
        }
    }

    private async Task<QuestionView> HandleAsync(
        ISubmittedCommand command,
        Func<CancellationToken, Task<QuestionView>> execute,
        CancellationToken stopping,
        CancellationToken ct)
    {
        if (command.SubmissionId is not { } id)
        {
            return await execute(ct);
        }

        SubmissionForm form = command.Form;
        string fingerprint = SubmissionFingerprint.Of(form);
        using var wait = new SubmissionWait(time, ct);
        while (true)
        {
            // The database first: a number that is written is answered whatever the lock says.
            if (await ReadFirstAsync(id, form, wait, ct) is { } written)
            {
                return Decide(written, form);
            }

            SubmissionAttempt attempt = locks.TryEnter(id);
            if (attempt.Lease is { } lease)
            {
                using (lease)
                {
                    // Another request may have written and let go between the first look and the lock.
                    if (await reader.FindAsync(id, ct) is { } writtenNow)
                    {
                        return Decide(writtenNow, form);
                    }

                    lease.Execute(fingerprint);
                    return await ExecuteAsync(id, form, execute, stopping, ct);
                }
            }

            SubmissionHold hold = attempt.Hold!;
            if (SubmissionHoldVerdict.Of(hold, form) is { } refusal)
            {
                throw refusal;
            }

            // The holder is only checking: a moment, one read of the database. Then decide again; a holder that does not settle in
            // five seconds means a slow database.
            if (!await wait.SettledAsync(hold.Settled))
            {
                throw new QuestionInProgressException();
            }
        }
    }

    // The first read of a repeat. When it fails, the lock may still know what the number is doing (spec B001, clarification 31; TD-40):
    // a number that is executing is answered 409 or 422 as if the database had been read, so a repeat never sees a plain 500 for a
    // question that is being written. No entry, or an entry freed meanwhile: the original failure goes on. This is the second place that
    // catches Exception (standard, section 6): it only decides what the failure means and rethrows what it cannot explain. The
    // cancellation by the token of this request is not a failure of the read.
    private async Task<SubmittedQuestion?> ReadFirstAsync(Guid id, SubmissionForm form, SubmissionWait wait, CancellationToken ct)
    {
        try
        {
            return await reader.FindAsync(id, ct);
        }
        catch (Exception failure) when (!ct.IsCancellationRequested)
        {
            Exception? refusal = await RefusalByLockAsync(id, form, wait);
            if (refusal is null)
            {
                throw;
            }

            LogFirstReadFailed(logger, id, refusal.GetType().Name, failure);
            throw refusal;
        }
    }

    // Peek, never TryEnter: a number is not taken while the database is down. A holder that is only checking is waited for within the
    // same five seconds, and the database is not read again.
    private async Task<Exception?> RefusalByLockAsync(Guid id, SubmissionForm form, SubmissionWait wait)
    {
        while (locks.Peek(id) is { } hold)
        {
            if (SubmissionHoldVerdict.Of(hold, form) is { } refusal)
            {
                return refusal;
            }

            if (!await wait.SettledAsync(hold.Settled))
            {
                return new QuestionInProgressException();
            }
        }

        return null;
    }

    private async Task<QuestionView> ExecuteAsync(
        Guid id,
        SubmissionForm form,
        Func<CancellationToken, Task<QuestionView>> execute,
        CancellationToken stopping,
        CancellationToken ct)
    {
        try
        {
            return await execute(ct);
        }
        catch (UniqueConflictException conflict) when (conflict.ConstraintName == QuestionDeadline.SubmissionIndex)
        {
            // The last defence: somebody wrote the number between our look and our write. Read what is there and decide like a retry.
            SubmittedQuestion written = await ReadInNewScopeAsync(id, stopping) ?? throw new InvalidOperationException(
                "The unique index on the number of submission was broken, but no question has the number.", conflict);
            return Decide(written, form);
        }
        catch (CommitOutcomeUnknownException unknown)
        {
            // The number stays "executing" meanwhile, so a repeat is answered 409 and the AI is not called again.
            LogOutcomeUnknown(logger, id, unknown);
            SubmittedQuestion? written = await SettleAsync(id, unknown.TransactionId, stopping);
            if (written is null)
            {
                // Not stored after all: the number is free again, and the request fails as an unexpected failure.
                throw;
            }

            return Decide(written, form);
        }
    }

    // Holds the number until the outcome of the commit is known (spec B001, clarification 17, criterion 15а; ADR 0010, addendum 3,
    // item 1). The question alone cannot tell: a read may start while the original transaction is still finishing its COMMIT and miss a
    // row that is about to appear. So the server is asked how the transaction ended: "aborted" or an id it does not know settles it as
    // not written; "committed" waits for the row, but only for a few reads - a row that stays unseen belongs to a transaction lost in a
    // crash whose number was given out again (TD-36, probe 031). The connection of the request is under suspicion, so everything is read
    // in a scope of its own. Any failure of these reads, whatever it is, is tried again every second: letting the number go without an
    // outcome could call the AI a second time. An outcome or the stopping of the application ends the wait.
    private async Task<SubmittedQuestion?> SettleAsync(Guid id, long? transactionId, CancellationToken stopping)
    {
        if (transactionId is not { } transaction)
        {
            // WriteTransaction always gives an id; from another implementation an empty one means COMMIT was never sent:
            // nothing is stored.
            return null;
        }

        // Counted in total, not reset by a failed read or "in progress": once "committed" is seen, each read without the row is evidence.
        int committedUnseen = 0;
        while (true)
        {
            try
            {
                (Look look, SubmittedQuestion? written) = await LookAsync(id, transaction, stopping);
                if (look is Look.Written or Look.NotWritten)
                {
                    return written;
                }

                if (look == Look.CommittedUnseen && ++committedUnseen >= QuestionDeadline.CommittedUnseenReads)
                {
                    // Committed, yet its question stays unseen: the number was given out again after a crash (TD-36).
                    LogCommittedUnseen(logger, id, transaction);
                    return null;
                }

                // Still in progress, or committed but not yet visible to a new snapshot: look again in a second.
                LogStillUnsettled(logger, id);
            }
            catch (Exception exception) when (!stopping.IsCancellationRequested)
            {
                LogRereadFailed(logger, id, exception);
            }

            await Task.Delay(QuestionDeadline.Reread, time, stopping);
        }
    }

    // One look after a lost commit, in a scope of its own: the question first - a visible row is a commit, whatever the status query
    // says or whether it works at all (GPT's check 20261215-185506-adr.json) - then the status of the transaction.
    private async Task<(Look Look, SubmittedQuestion? Written)> LookAsync(Guid id, long transaction, CancellationToken stopping)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ISubmissionReader fresh = scope.ServiceProvider.GetRequiredService<ISubmissionReader>();
        if (await fresh.FindAsync(id, stopping) is { } written)
        {
            return (Look.Written, written);
        }

        return await fresh.StatusAsync(transaction, stopping) switch
        {
            // The server no longer knows the id (it cannot be younger than this request, or it was lost in a crash), and no row.
            CommitState.Aborted or CommitState.Unknown => (Look.NotWritten, null),
            CommitState.Committed => (Look.CommittedUnseen, null),
            _ => (Look.Pending, null),
        };
    }

    private async Task<SubmittedQuestion?> ReadInNewScopeAsync(Guid id, CancellationToken ct)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ISubmissionReader>().FindAsync(id, ct);
    }

    // The same number, the same command: the written question. Any other command: the number is taken.
    private static QuestionView Decide(SubmittedQuestion written, SubmissionForm form) =>
        SubmissionFingerprint.Matches(written.Fingerprint, form) ? written.View : throw new SubmissionMismatchException();

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "The outcome of the commit of submission {SubmissionId} is unknown; reading it again")]
    private static partial void LogOutcomeUnknown(ILogger logger, Guid submissionId, Exception exception);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Reading submission {SubmissionId} failed, but the number is held by another request; answering {Refusal}")]
    private static partial void LogFirstReadFailed(ILogger logger, Guid submissionId, string refusal, Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Reading submission {SubmissionId} after a lost commit failed; trying again")]
    private static partial void LogRereadFailed(ILogger logger, Guid submissionId, Exception exception);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "The commit of submission {SubmissionId} is not settled yet; looking again in a second")]
    private static partial void LogStillUnsettled(ILogger logger, Guid submissionId);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Transaction {TransactionId} of submission {SubmissionId} is committed but its question is not there; "
            + "counted as not written")]
    private static partial void LogCommittedUnseen(ILogger logger, Guid submissionId, long transactionId);

    // What one look after a lost commit found.
    private enum Look
    {
        Written,
        NotWritten,
        CommittedUnseen,
        Pending,
    }
}
