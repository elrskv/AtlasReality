using Atlas.Application.Common.Errors;
using System.Data.Common;
using Atlas.Application.Common.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore.Storage;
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
            SubmittedQuestion? written = await ReadUntilAnsweredAsync(id, stopping);
            if (written is null)
            {
                // Not stored after all: the number is free again, and the request fails as an unexpected failure.
                throw;
            }

            return Decide(written, form);
        }
    }

    // The connection of the request is under suspicion after a lost commit, so the question is read in a scope of its own, and again
    // every second while the database is unreachable (a transient fault) until it answers or the application stops. Any other fault is
    // not about the connection and retrying would not help: the waiting ends, the number is let go and the request fails as it was.
    private async Task<SubmittedQuestion?> ReadUntilAnsweredAsync(Guid id, CancellationToken stopping)
    {
        while (true)
        {
            try
            {
                return await ReadInNewScopeAsync(id, stopping);
            }
            catch (Exception exception) when (exception is not OperationCanceledException && IsTransient(exception))
            {
                LogRereadFailed(logger, id, exception);
                await Task.Delay(QuestionDeadline.Reread, time, stopping);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                LogRereadGaveUp(logger, id, exception);
                return null;
            }
        }
    }

    // A fault of the database or of the connection to it: the driver's, the network's, a timeout, or the retries of EF Core given up.
    private static bool IsTransient(Exception exception)
    {
        if (exception is DbException or IOException or TimeoutException or RetryLimitExceededException)
        {
            return true;
        }

        return exception.InnerException is { } inner && IsTransient(inner);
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

    [LoggerMessage(Level = LogLevel.Error,
        Message = "Reading submission {SubmissionId} after a lost commit failed for a reason that is not the connection; giving up")]
    private static partial void LogRereadGaveUp(ILogger logger, Guid submissionId, Exception exception);
}
