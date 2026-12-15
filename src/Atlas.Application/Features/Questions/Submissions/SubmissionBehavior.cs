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
            if (await reader.FindAsync(id, ct) is { } written)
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
            if (hold.Phase == SubmissionPhase.Executing)
            {
                bool same = SubmissionFingerprint.Matches(hold.Fingerprint, form);
                throw same ? new QuestionInProgressException() : new SubmissionMismatchException();
            }

            // The holder is only checking: a moment, one read of the database. Then decide again; a holder that does not settle in
            // five seconds means a slow database.
            if (!await wait.SettledAsync(hold.Settled))
            {
                throw new QuestionInProgressException();
            }
        }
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
    // row that is about to appear. So the server is asked how the transaction ended, and only "committed" or "aborted" settles it. The
    // connection of the request is under suspicion, so everything is read in a scope of its own. Any failure of these reads, whatever it
    // is, is tried again every second: letting the number go without an outcome could call the AI a second time. Only the stopping of the
    // application ends the wait.
    private async Task<SubmittedQuestion?> SettleAsync(Guid id, long? transactionId, CancellationToken stopping)
    {
        if (transactionId is not { } transaction)
        {
            // WriteTransaction always gives an id; from another implementation an empty one means COMMIT was never sent:
            // nothing is stored.
            return null;
        }

        while (true)
        {
            try
            {
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                ISubmissionReader fresh = scope.ServiceProvider.GetRequiredService<ISubmissionReader>();
                // A visible row is a commit, whatever the status query says or whether it works at all (GPT's check
                // 20261215-185506-adr.json): it is read first.
                if (await fresh.FindAsync(id, stopping) is { } written)
                {
                    return written;
                }

                switch (await fresh.StatusAsync(transaction, stopping))
                {
                    case CommitState.Aborted:
                    // The server no longer knows the id (it cannot be younger than this request), and its row was not there.
                    case CommitState.Unknown:
                        return null;
                    default:
                        // Still in progress, or committed but not yet visible to a new snapshot: look again in a second.
                        LogStillUnsettled(logger, id);
                        break;
                }
            }
            catch (Exception exception) when (!stopping.IsCancellationRequested)
            {
                LogRereadFailed(logger, id, exception);
            }

            await Task.Delay(QuestionDeadline.Reread, time, stopping);
        }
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Reading submission {SubmissionId} after a lost commit failed; trying again")]
    private static partial void LogRereadFailed(ILogger logger, Guid submissionId, Exception exception);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "The commit of submission {SubmissionId} is not settled yet; looking again in a second")]
    private static partial void LogStillUnsettled(ILogger logger, Guid submissionId);
}
