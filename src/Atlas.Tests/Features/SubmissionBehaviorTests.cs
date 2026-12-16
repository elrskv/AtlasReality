using System.Collections.Concurrent;
using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Ask = Atlas.Application.Features.Questions.AskQuestion.Command;
using AskNext = Atlas.Application.Features.Questions.AskNextQuestion.Command;

namespace Atlas.Tests.Features;

/// <summary>
/// The step of the pipeline that handles a submitted question (spec B001, clarifications 17 and 26; criterion 15a), without a database
/// and without the AI: a real lock, a real fingerprint, a reader kept in memory and a clock that moves only when the test moves it.
/// </summary>
public sealed class SubmissionBehaviorTests
{
    private static readonly Guid Id = Guid.Parse("11111111-2222-4333-8444-555555555555");

    // The id of the transaction whose COMMIT lost its confirmation; the reader of a test says how it ended.
    private const long Transaction = 41;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_question_without_a_number_runs_and_the_deadline_applies_to_it()
    {
        var h = new Harness();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        Task<QuestionView> call = h.RunAsync(new Ask("why"), async token =>
        {
            started.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            return Harness.ViewOf(1);
        });
        await started.Task;
        h.Time.Advance(TimeSpan.FromSeconds(189));
        Assert.False(call.IsCompleted);
        h.Time.Advance(TimeSpan.FromSeconds(1));

        await Assert.ThrowsAsync<AiTimeoutException>(() => call);
        Assert.Equal(0, h.Reader.Finds);
    }

    [Fact]
    public async Task The_deadline_applies_to_a_question_with_a_number_and_frees_the_number()
    {
        var h = new Harness();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), async token =>
        {
            started.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            return Harness.ViewOf(1);
        });
        await started.Task;
        h.Time.Advance(QuestionDeadline.Total);

        await Assert.ThrowsAsync<AiTimeoutException>(() => call);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task The_application_stopping_is_not_a_missed_deadline()
    {
        var h = new Harness();
        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), async token =>
        {
            started.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            return Harness.ViewOf(1);
        }, stopping.Token);
        await started.Task;
        await stopping.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => call);
    }

    [Fact]
    public async Task A_new_number_runs_the_command_and_holds_the_number_as_executing_meanwhile()
    {
        var h = new Harness();
        SubmissionHold? seen = null;

        QuestionView view = await h.RunAsync(new Ask("why", Id), _ =>
        {
            seen = h.Locks.Peek(Id);
            return Task.FromResult(Harness.ViewOf(7));
        });

        Assert.Equal(7, view.Id);
        Assert.Equal(SubmissionPhase.Executing, seen!.Phase);
        Assert.Equal(SubmissionFingerprint.Of(SubmissionForm.Own("why")), seen.Fingerprint);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_failing_command_lets_the_number_go()
    {
        var h = new Harness();

        await Assert.ThrowsAsync<AiBadAnswerException>(() =>
            h.RunAsync(new Ask("why", Id), _ => throw new AiBadAnswerException(MessageKey.AiNoAnswer.With())));

        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_written_number_gives_the_written_question_and_does_not_run_the_command()
    {
        var h = new Harness();
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        int runs = 0;

        QuestionView view = await h.RunAsync(new Ask("  why ", Id), _ =>
        {
            runs++;
            return Task.FromResult(Harness.ViewOf(8));
        });

        Assert.Equal(7, view.Id);
        Assert.Equal(0, runs);
    }

    [Fact]
    public async Task A_written_number_with_another_command_is_a_mismatch()
    {
        var h = new Harness();
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        int runs = 0;

        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new Ask("another text", Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new AskNext(5, 2, Id), _ => Task.FromResult(Harness.ViewOf(++runs))));

        Assert.Equal(0, runs);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Theory]
    [InlineData(5, 2, 5, 2, true)]
    [InlineData(5, 2, 5, 3, false)]
    [InlineData(5, 2, 6, 2, false)]
    public async Task A_next_question_is_the_same_only_with_the_same_question_and_number(int id, int n, int again, int nAgain, bool same)
    {
        var h = new Harness();
        h.Reader.StoreForm(Id, SubmissionForm.Next(id, n), Harness.ViewOf(7));

        Task<QuestionView> call = h.RunAsync(new AskNext(again, nAgain, Id), _ => Task.FromResult(Harness.ViewOf(8)));

        if (same)
        {
            Assert.Equal(7, (await call).Id);
        }
        else
        {
            await Assert.ThrowsAsync<SubmissionMismatchException>(() => call);
        }
    }

    [Fact]
    public async Task A_record_of_a_version_the_code_does_not_know_is_another_question()
    {
        var h = new Harness();
        // The hash is right but the version is one this code cannot read: it must not pass for the same question.
        string hex = SubmissionFingerprint.Of(SubmissionForm.Own("why"))[3..];
        h.Reader.StoreRaw(Id, "v2:" + hex, Harness.ViewOf(7));

        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(8))));
    }

    [Fact]
    public async Task A_repeat_while_the_same_command_executes_is_in_progress_and_another_command_is_a_mismatch()
    {
        var h = new Harness();
        var release = new TaskCompletionSource<QuestionView>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task<QuestionView> first = h.RunAsync(new Ask("why", Id), _ =>
        {
            started.SetResult();
            return release.Task;
        });
        await started.Task;
        int runs = 0;

        await Assert.ThrowsAsync<QuestionInProgressException>(() =>
            h.RunAsync(new Ask(" why", Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new Ask("other", Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new AskNext(1, 1, Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        release.SetResult(Harness.ViewOf(7));

        Assert.Equal(7, (await first).Id);
        Assert.Equal(0, runs);
    }

    [Fact]
    public async Task A_repeat_is_answered_from_the_database_even_while_another_request_checks_the_number()
    {
        var h = new Harness();
        // Request B (another text) took the number that A had just let go, and is held in its second look at the database: it has the
        // number and has not decided yet. A's question is in the database by then.
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var letGo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, letGo.Task) : Task.CompletedTask;
        Task<QuestionView> b = h.RunAsync(new Ask("another text", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await secondLook.Task;
        Assert.Equal(SubmissionPhase.Checking, h.Locks.Peek(Id)!.Phase);
        h.Reader.OnFind = null;
        h.Reader.Store(Id, "why", Harness.ViewOf(7));

        // The repeat of A finds the question in the database at once, whatever the lock says.
        Assert.Equal(7, (await h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(98)))).Id);
        letGo.SetResult();

        // B decides after its look: the number is A's.
        await Assert.ThrowsAsync<SubmissionMismatchException>(() => b);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_request_that_meets_a_number_in_checking_before_it_is_written_waits_and_then_decides_again()
    {
        var h = new Harness();
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var letGo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, letGo.Task) : Task.CompletedTask;
        Task<QuestionView> b = h.RunAsync(new Ask("another text", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await secondLook.Task;
        h.Reader.OnFind = null;

        // A repeat that comes now finds nothing in the database and the number only being checked: it waits for the outcome.
        int timers = h.Time.CreatedTimers;
        Task<QuestionView> repeat = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(98)));
        await WaitForTimersAsync(h.Time, timers + 2);
        Assert.False(repeat.IsCompleted);
        // A's question appears, B finds it and lets the number go: the repeat decides again and is answered with it.
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        letGo.SetResult();

        await Assert.ThrowsAsync<SubmissionMismatchException>(() => b);
        Assert.Equal(7, (await repeat).Id);
    }

    [Fact]
    public async Task A_number_that_stays_in_checking_for_five_seconds_is_in_progress()
    {
        var h = new Harness();
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var never = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, never.Task) : Task.CompletedTask;
        Task<QuestionView> holder = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(7)));
        await secondLook.Task;
        h.Reader.OnFind = null;

        int timers = h.Time.CreatedTimers;
        Task<QuestionView> repeat = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await WaitForTimersAsync(h.Time, timers + 2);
        h.Time.Advance(QuestionDeadline.CheckingWait - TimeSpan.FromMilliseconds(1));
        Assert.False(repeat.IsCompleted);
        h.Time.Advance(TimeSpan.FromMilliseconds(1));

        await Assert.ThrowsAsync<QuestionInProgressException>(() => repeat);
        never.SetResult();
        Assert.Equal(7, (await holder).Id);
    }

    // The first read of a repeat fails (spec B001, clarification 31; TD-40): the lock entry decides what the failure means.
    [Fact]
    public async Task A_failed_first_read_with_no_entry_is_the_original_failure_and_takes_no_number()
    {
        var h = new Harness();
        var failure = new InvalidOperationException("the database is down");
        h.Reader.OnFind = (_, _) => Task.FromException(failure);

        InvalidOperationException thrown = await Assert.ThrowsAsync<InvalidOperationException>(
            () => h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99))));

        Assert.Same(failure, thrown);
        Assert.Equal(1, h.Reader.Finds);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_failed_first_read_while_the_number_executes_is_in_progress_or_a_mismatch_by_the_command()
    {
        var h = new Harness();
        var release = new TaskCompletionSource<QuestionView>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task<QuestionView> first = h.RunAsync(new Ask("why", Id), _ =>
        {
            started.SetResult();
            return release.Task;
        });
        await started.Task;
        h.Reader.OnFind = (_, _) => Task.FromException(new InvalidOperationException("the database is down"));
        int runs = 0;

        await Assert.ThrowsAsync<QuestionInProgressException>(() =>
            h.RunAsync(new Ask(" why", Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        await Assert.ThrowsAsync<SubmissionMismatchException>(() =>
            h.RunAsync(new Ask("other", Id), _ => Task.FromResult(Harness.ViewOf(++runs))));
        h.Reader.OnFind = null;
        release.SetResult(Harness.ViewOf(7));

        Assert.Equal(7, (await first).Id);
        Assert.Equal(0, runs);
    }

    [Fact]
    public async Task A_failed_first_read_while_the_number_is_checked_waits_and_answers_by_what_the_holder_does()
    {
        var h = new Harness();
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var letGo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource<QuestionView>(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, letGo.Task) : Task.CompletedTask;
        Task<QuestionView> holder = h.RunAsync(new Ask("why", Id), _ => release.Task);
        await secondLook.Task;
        h.Reader.OnFind = (_, _) => Task.FromException(new InvalidOperationException("the database is down"));

        int timers = h.Time.CreatedTimers;
        Task<QuestionView> repeat = h.RunAsync(new Ask("other", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await WaitForTimersAsync(h.Time, timers + 2);
        Assert.False(repeat.IsCompleted);
        // The holder finds nothing and goes on to execute: the repeat, another command, is a mismatch. The database is read once by it.
        letGo.SetResult();

        await Assert.ThrowsAsync<SubmissionMismatchException>(() => repeat);
        Assert.Equal(3, h.Reader.Finds);
        release.SetResult(Harness.ViewOf(7));
        Assert.Equal(7, (await holder).Id);
    }

    [Fact]
    public async Task A_failed_first_read_while_the_holder_lets_the_number_go_is_the_original_failure()
    {
        var h = new Harness();
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var letGo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, letGo.Task) : Task.CompletedTask;
        Task<QuestionView> holder = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await secondLook.Task;
        var failure = new InvalidOperationException("the database is down");
        h.Reader.OnFind = (_, _) => Task.FromException(failure);

        int timers = h.Time.CreatedTimers;
        Task<QuestionView> repeat = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(98)));
        await WaitForTimersAsync(h.Time, timers + 2);
        // The holder finds the question, answers and lets go: the number is free and the repeat does not read the database again.
        h.Reader.OnFind = null;
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        letGo.SetResult();

        Assert.Equal(7, (await holder).Id);
        Assert.Same(failure, await Assert.ThrowsAsync<InvalidOperationException>(() => repeat));
        Assert.Equal(3, h.Reader.Finds);
    }

    [Fact]
    public async Task A_failed_first_read_while_the_number_stays_checked_for_five_seconds_is_in_progress()
    {
        var h = new Harness();
        var secondLook = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var never = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        h.Reader.OnFind = (_, call) => call == 2 ? Pause(secondLook, never.Task) : Task.CompletedTask;
        Task<QuestionView> holder = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(7)));
        await secondLook.Task;
        h.Reader.OnFind = (_, _) => Task.FromException(new InvalidOperationException("the database is down"));

        int timers = h.Time.CreatedTimers;
        Task<QuestionView> repeat = h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99)));
        await WaitForTimersAsync(h.Time, timers + 2);
        h.Time.Advance(QuestionDeadline.CheckingWait - TimeSpan.FromMilliseconds(1));
        Assert.False(repeat.IsCompleted);
        h.Time.Advance(TimeSpan.FromMilliseconds(1));

        await Assert.ThrowsAsync<QuestionInProgressException>(() => repeat);
        h.Reader.OnFind = null;
        never.SetResult();
        Assert.Equal(7, (await holder).Id);
    }

    [Fact]
    public async Task A_first_read_cancelled_by_the_token_of_the_request_is_not_replaced_by_the_lock()
    {
        var h = new Harness();
        var release = new TaskCompletionSource<QuestionView>(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task<QuestionView> first = h.RunAsync(new Ask("why", Id), _ =>
        {
            started.SetResult();
            return release.Task;
        });
        await started.Task;
        using var stopping = new CancellationTokenSource();
        h.Reader.OnFind = (_, _) => Cancel(stopping);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99)), stopping.Token));

        h.Reader.OnFind = null;
        release.SetResult(Harness.ViewOf(7));
        Assert.Equal(7, (await first).Id);

        static Task Cancel(CancellationTokenSource source)
        {
            source.Cancel();
            return Task.FromException(new OperationCanceledException(source.Token));
        }
    }

    [Fact]
    public async Task A_collision_of_the_index_with_the_same_command_gives_the_written_question()
    {
        var h = new Harness();

        QuestionView view = await h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.Store(Id, "why", Harness.ViewOf(7));
            throw new UniqueConflictException(QuestionDeadline.SubmissionIndex, new InvalidOperationException());
        });

        Assert.Equal(7, view.Id);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_collision_of_the_index_with_another_command_is_a_mismatch()
    {
        var h = new Harness();

        await Assert.ThrowsAsync<SubmissionMismatchException>(() => h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.Store(Id, "another question", Harness.ViewOf(7));
            throw new UniqueConflictException(QuestionDeadline.SubmissionIndex, new InvalidOperationException());
        }));
    }

    [Fact]
    public async Task A_collision_of_another_index_is_not_a_retry()
    {
        var h = new Harness();

        await Assert.ThrowsAsync<UniqueConflictException>(() => h.RunAsync(new Ask("why", Id), _ =>
            throw new UniqueConflictException("ix_visit_knowledge_id", new InvalidOperationException())));
    }

    [Fact]
    public async Task A_lost_commit_that_was_stored_gives_the_written_question_and_a_repeat_meanwhile_is_in_progress()
    {
        var h = new Harness();
        var reading = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var letGo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
        {
            // From now on the reads of the request wait: the outcome of the commit is being learnt.
            h.Reader.OnFind = (_, _) => Pause(reading, letGo.Task);
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });
        await reading.Task;
        h.Reader.OnFind = null;

        // The number is still held as executing and the database does not show the question yet: nobody asks the AI again for it.
        await Assert.ThrowsAsync<QuestionInProgressException>(() =>
            h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99))));
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        letGo.SetResult();

        Assert.Equal(7, (await call).Id);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_lost_commit_that_was_not_stored_fails_and_frees_the_number()
    {
        var h = new Harness();

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => h.RunAsync(new Ask("why", Id), _ =>
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"))));

        Assert.Null(h.Locks.Peek(Id));
        // The number is free: a repeat runs the command.
        QuestionView again = await h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(8)));
        Assert.Equal(8, again.Id);
    }

    [Fact]
    public async Task After_a_lost_commit_the_database_is_asked_again_every_second_until_it_answers()
    {
        var h = new Harness();
        int fails = 2;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.Store(Id, "why", Harness.ViewOf(7));
            h.Reader.OnFind = (_, _) => fails-- > 0 ? throw new IOException("the database is down") : Task.CompletedTask;
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });

        // The deadline of the request is one timer; every pause between two reads is another.
        for (int second = 1; second <= 2; second++)
        {
            await WaitForTimersAsync(h.Time, 1 + second);
            Assert.False(call.IsCompleted);
            h.Time.Advance(QuestionDeadline.Reread);
        }

        Assert.Equal(7, (await call).Id);
    }

    // B001, clarification 17: the number is held until the outcome is known, whatever goes wrong while it is learnt.
    [Fact]
    public async Task A_fault_of_the_look_after_a_lost_commit_that_is_not_the_database_is_tried_again_and_the_number_stays_held()
    {
        var h = new Harness();
        int fails = 1;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.Store(Id, "why", Harness.ViewOf(7));
            var bug = new InvalidOperationException("a bug, not a lost connection");
            h.Reader.OnFind = (_, _) => fails-- > 0 ? throw bug : Task.CompletedTask;
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });

        await WaitForTimersAsync(h.Time, 2);
        Assert.False(call.IsCompleted);
        Assert.NotNull(h.Locks.Peek(Id));
        h.Time.Advance(QuestionDeadline.Reread);

        Assert.Equal(7, (await call).Id);
    }

    // ADR 0010, addendum 3, item 1: a read that finds nothing while the transaction is still committing does not settle anything.
    [Fact]
    public async Task A_commit_still_in_progress_is_waited_for_and_its_question_is_given_once_it_is_committed()
    {
        var h = new Harness();
        h.Reader.Status = _ => CommitState.InProgress;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT")));

        await WaitForTimersAsync(h.Time, 2);
        // Meanwhile the number is held: a repeat is in progress, the AI is not asked.
        await Assert.ThrowsAsync<QuestionInProgressException>(() =>
            h.RunAsync(new Ask("why", Id), _ => Task.FromResult(Harness.ViewOf(99))));
        h.Reader.Store(Id, "why", Harness.ViewOf(7));
        h.Reader.Status = id => id == Transaction ? CommitState.Committed : CommitState.Unknown;
        h.Time.Advance(QuestionDeadline.Reread);

        Assert.Equal(7, (await call).Id);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task An_aborted_commit_fails_and_frees_the_number_after_one_look_at_the_question()
    {
        var h = new Harness();
        h.Reader.Status = _ => CommitState.Aborted;
        int before = 0;

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => h.RunAsync(new Ask("why", Id), _ =>
        {
            before = h.Reader.Finds;
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        }));

        Assert.Equal(before + 1, h.Reader.Finds);
        Assert.Null(h.Locks.Peek(Id));
    }

    // TD-36, probe 031: after a crash of the server the lost transaction's number is given out again; another transaction commits with
    // it, so the status says "committed" while the question never appears. A few reads, then not written and the number is free.
    [Fact]
    public async Task A_commit_that_stays_committed_without_its_question_is_not_written_after_a_few_reads_and_frees_the_number()
    {
        var h = new Harness();
        h.Reader.Status = _ => CommitState.Committed;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT")));

        // The deadline of the request is one timer; each pause between two reads is another.
        for (int pause = 1; pause < QuestionDeadline.CommittedUnseenReads; pause++)
        {
            await WaitForTimersAsync(h.Time, 1 + pause);
            Assert.False(call.IsCompleted);
            Assert.NotNull(h.Locks.Peek(Id));
            h.Time.Advance(QuestionDeadline.Reread);
        }

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => call);
        Assert.Equal(QuestionDeadline.CommittedUnseenReads, h.Reader.Statuses);
        Assert.Null(h.Locks.Peek(Id));
    }

    // The other side of the bound: committed and unseen twice, the row there on the third read - the question, the number not let go.
    [Fact]
    public async Task A_committed_question_that_appears_before_the_bound_is_given()
    {
        var h = new Harness();
        h.Reader.Status = _ => CommitState.Committed;
        int looks = 0;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
        {
            // Counted from the first look after the lost commit; the row is there on the last look the bound allows.
            h.Reader.OnFind = (_, _) => Appear(h, ++looks == QuestionDeadline.CommittedUnseenReads);
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });

        for (int pause = 1; pause < QuestionDeadline.CommittedUnseenReads; pause++)
        {
            await WaitForTimersAsync(h.Time, 1 + pause);
            h.Time.Advance(QuestionDeadline.Reread);
        }

        Assert.Equal(7, (await call).Id);
        Assert.Equal(QuestionDeadline.CommittedUnseenReads - 1, h.Reader.Statuses);
    }

    // The count is in total: a failed read or "in progress" between two committed reads does not start it again.
    [Fact]
    public async Task The_count_of_committed_reads_is_not_reset_by_a_failed_read_or_a_commit_in_progress()
    {
        var h = new Harness();
        int status = 0;
        CommitState[] states = [CommitState.Committed, CommitState.InProgress, CommitState.Committed, CommitState.Committed];
        h.Reader.Status = _ => states[Math.Min(status++, states.Length - 1)];
        int looks = 0;
        Task<QuestionView> call = h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.OnFind = (_, _) => ++looks == 3 ? throw new IOException("the database is down") : Task.CompletedTask;
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });

        // Looks: committed, in progress, failed, committed, committed - the third committed ends it after four pauses. A count that
        // started again after the failed read would need two more.
        for (int pause = 1; pause <= 4; pause++)
        {
            await WaitForTimersAsync(h.Time, 1 + pause);
            h.Time.Advance(QuestionDeadline.Reread);
        }

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => call.WaitAsync(TimeSpan.FromSeconds(10), Ct));
        Assert.Equal(5, looks);
        Assert.Null(h.Locks.Peek(Id));
    }

    // A visible row settles the wait even when the status query never works (GPT's check 20261215-185506-adr.json).
    [Fact]
    public async Task A_visible_question_settles_a_lost_commit_even_when_the_status_query_keeps_failing()
    {
        var h = new Harness();
        h.Reader.Status = _ => throw new InvalidOperationException("pg_xact_status is not answering");

        QuestionView view = await h.RunAsync(new Ask("why", Id), _ =>
        {
            h.Reader.Store(Id, "why", Harness.ViewOf(7));
            throw new CommitOutcomeUnknownException(Transaction, new IOException("connection lost at COMMIT"));
        });

        Assert.Equal(7, view.Id);
        Assert.Equal(0, h.Reader.Statuses);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task A_commit_that_was_never_sent_fails_at_once_and_frees_the_number()
    {
        var h = new Harness();
        int before = 0;

        await Assert.ThrowsAsync<CommitOutcomeUnknownException>(() => h.RunAsync(new Ask("why", Id), _ =>
        {
            before = h.Reader.Finds;
            throw new CommitOutcomeUnknownException(null, new IOException("connection lost before COMMIT"));
        }));

        Assert.Equal(before, h.Reader.Finds);
        Assert.Equal(0, h.Reader.Statuses);
        Assert.Null(h.Locks.Peek(Id));
    }

    [Fact]
    public async Task Another_request_goes_straight_through_without_a_deadline()
    {
        var h = new Harness();
        var behavior = new SubmissionBehavior<Atlas.Application.Features.Questions.GetQuestion.Query, QuestionView>(
            h.Locks,
            h.Reader,
            h.Services.GetRequiredService<IServiceScopeFactory>(),
            h.Time,
            NullLogger<SubmissionBehavior<Atlas.Application.Features.Questions.GetQuestion.Query, QuestionView>>.Instance);
        CancellationToken seen = default;

        QuestionView view = await behavior.Handle(new Atlas.Application.Features.Questions.GetQuestion.Query(1), token =>
        {
            seen = token;
            return Task.FromResult(Harness.ViewOf(1));
        }, Ct);

        Assert.Equal(1, view.Id);
        Assert.Equal(Ct, seen);
        Assert.Equal(0, h.Time.CreatedTimers);
    }

    // The question appears in the database at this look.
    private static Task Appear(Harness h, bool now)
    {
        if (now)
        {
            h.Reader.Store(Id, "why", Harness.ViewOf(7));
        }

        return Task.CompletedTask;
    }

    // Says the request is here, then waits until the test lets it go.
    private static async Task Pause(TaskCompletionSource reached, Task until)
    {
        reached.TrySetResult();
        await until;
    }

    // The request makes its timers on a thread of its own: wait until the clock has made as many as the test expects.
    private static async Task WaitForTimersAsync(ManualTimeProvider time, int created)
    {
        for (int i = 0; i < 5000 && time.CreatedTimers < created; i++)
        {
            await Task.Delay(1, Ct);
        }

        Assert.True(time.CreatedTimers >= created, "the request did not wait on the clock");
    }

    private sealed class Harness
    {
        public Harness()
        {
            Reader = new MemoryReader();
            Services = new ServiceCollection().AddSingleton<ISubmissionReader>(Reader).BuildServiceProvider();
        }

        public ManualTimeProvider Time { get; } = new();

        public SubmissionLock Locks { get; } = new();

        public MemoryReader Reader { get; }

        public ServiceProvider Services { get; }

        public static QuestionView ViewOf(int id) =>
            new(id, "why", "because", Verification.AiCreated, [], [], new DateTimeOffset(2026, 12, 11, 0, 0, 0, TimeSpan.Zero));

        public Task<QuestionView> RunAsync(
            Ask command, Func<CancellationToken, Task<QuestionView>> next, CancellationToken? stopping = null) =>
            Behavior<Ask>().Handle(command, token => next(token), stopping ?? Ct);

        public Task<QuestionView> RunAsync(AskNext command, Func<CancellationToken, Task<QuestionView>> next) =>
            Behavior<AskNext>().Handle(command, token => next(token), Ct);

        private SubmissionBehavior<T, QuestionView> Behavior<T>() where T : notnull
        {
            return new(Locks, Reader, Services.GetRequiredService<IServiceScopeFactory>(), Time,
                NullLogger<SubmissionBehavior<T, QuestionView>>.Instance);
        }
    }

    private sealed class MemoryReader : ISubmissionReader
    {
        private readonly ConcurrentDictionary<Guid, SubmittedQuestion> _written = new();
        private readonly ConcurrentDictionary<Guid, int> _calls = new();
        private int _finds;

        private int _statuses;

        public int Finds => Volatile.Read(ref _finds);

        /// <summary>How many times the status of a transaction was asked.</summary>
        public int Statuses => Volatile.Read(ref _statuses);

        /// <summary>How a transaction ended; by default the server does not know it, and the row decides.</summary>
        public Func<long, CommitState> Status { get; set; } = _ => CommitState.Unknown;

        /// <summary>Runs in each look, before it answers: the number and how many looks there have been for it (counted from 1).</summary>
        public Func<Guid, int, Task>? OnFind { get; set; }

        public void Store(Guid id, string text, QuestionView view) => StoreForm(id, SubmissionForm.Own(text), view);

        public void StoreForm(Guid id, SubmissionForm form, QuestionView view) => StoreRaw(id, SubmissionFingerprint.Of(form), view);

        public void StoreRaw(Guid id, string fingerprint, QuestionView view) => _written[id] = new SubmittedQuestion(fingerprint, view);

        public async Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct)
        {
            Interlocked.Increment(ref _finds);
            int call = _calls.AddOrUpdate(id, 1, (_, n) => n + 1);
            Func<Guid, int, Task>? hook = OnFind;
            if (hook is not null)
            {
                await hook(id, call);
            }

            return _written.GetValueOrDefault(id);
        }

        public Task<CommitState> StatusAsync(long transactionId, CancellationToken ct)
        {
            Interlocked.Increment(ref _statuses);
            return Task.FromResult(Status(transactionId));
        }
    }
}
