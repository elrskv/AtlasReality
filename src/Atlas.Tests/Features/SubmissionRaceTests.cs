using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 15a, the races (spec B001 1.3, clarification 17): the lock between the look and the write, the unique index as the last
/// defence, a commit whose confirmation is lost. The test stops the service at the points of <see cref="GateHooks"/>.
/// </summary>
public sealed class SubmissionRaceTests(TestDatabase database, GatedFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedFactory>
{
    // The isolation of tests itself: a request a test left running must not write after the test has ended (GPT's check
    // 20261216-031158-standard.json). The end of the test is played by Retire, which the cleanup calls first.
    [Fact]
    public async Task A_request_held_before_its_transaction_across_the_end_of_its_test_never_commits()
    {
        var key = Guid.NewGuid();
        var held = new Gate();
        Task Hold() => held.PassAsync();
        Hooks.BeforeBegin = Hold;

        Task<HttpResponseMessage> asking = AskAsync(Fresh(), key);
        await held.ReachedAsync();
        Hooks.Retire();
        held.Open();
        HttpResponseMessage response = await asking;

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(0, await CountAsync("question", $"submission_id = '{key}'"));
    }

    // Cleanup waits for a commit already under way (GPT's check 20261216-032849-diff.json): held at COMMIT, the request keeps the drain
    // open; let go after the end of its test, it does not commit.
    [Fact]
    public async Task Cleanup_waits_for_a_request_held_at_its_commit_and_the_request_does_not_commit_after_the_end_of_its_test()
    {
        var key = Guid.NewGuid();
        var held = new Gate();
        Task Hold(CancellationToken ct) => held.PassAsync(ct);
        Hooks.BeforeCommit = Hold;

        Task<HttpResponseMessage> asking = AskAsync(Fresh(), key);
        await held.ReachedAsync();
        Hooks.Retire();
        Task draining = Hooks.DrainAsync();
        await Task.Delay(200, Ct);
        bool drainedEarly = draining.IsCompleted;
        held.Open();
        await draining;
        HttpResponseMessage response = await asking;

        Assert.False(drainedEarly, "cleanup did not wait for the request held at its commit");
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(0, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_number_written_between_the_look_and_the_write_with_the_same_command_gives_the_written_question()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await gate.ReachedAsync();
        // Another writer commits the same submission while the AI is still answering: the index is what stops the second row.
        int other = await InsertQuestionAsync(key, FingerprintOf(text), text);
        gate.Open();
        QuestionView view = await OkAsync(await asking);

        Assert.Equal(other, view.Id);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
        Assert.Equal(1, Hooks.AiCalls);
    }

    [Fact]
    public async Task A_number_written_between_the_look_and_the_write_with_another_command_is_a_mismatch()
    {
        var key = Guid.NewGuid();
        var gate = new Gate();
        Hooks.AiBefore = (_, ct) => gate.PassAsync(ct);

        Task<HttpResponseMessage> asking = AskAsync(Fresh(), key);
        await gate.ReachedAsync();
        await InsertQuestionAsync(key, FingerprintOf("Совсем другой вопрос"), "Совсем другой вопрос");
        gate.Open();
        HttpResponseMessage response = await asking;

        await Expect.AssertAsync(response, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_lock_taken_by_another_text_right_after_the_write_does_not_hide_the_written_question()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var aiGate = new Gate();
        var afterLook = new Gate();
        var checking = new Gate();
        Hooks.AiBefore = (_, ct) => aiGate.PassAsync(ct);
        // The looks for this number are counted: A makes the first two, B (another text) the third and the fourth. B is stopped after
        // its first look (it has seen no question) and again after its look in the lock, where it holds the number as "checking".
        Hooks.AfterFind = (_, look) => look switch
        {
            3 => afterLook.PassAsync(),
            4 => checking.PassAsync(),
            _ => Task.CompletedTask,
        };

        // A asks and is stopped in the AI; B looks, finds nothing and is stopped before it takes the number.
        Task<HttpResponseMessage> a = AskAsync(text, key);
        await aiGate.ReachedAsync();
        Task<HttpResponseMessage> b = AskAsync(Fresh("Другой"), key);
        await afterLook.ReachedAsync();
        // A writes and lets the number go; B then takes it free.
        aiGate.Open();
        QuestionView written = await OkAsync(await a);
        afterLook.Open();
        await checking.ReachedAsync();

        // B holds the number as "checking", with A's question already in the database: A's retry and the lookup by number must be answered
        // with it, not with 409 or 422.
        QuestionView retry = await OkAsync(await AskAsync(text, key));
        Task<HttpResponseMessage> lookup = FindAsync(key);
        await Task.Delay(200, Ct);
        Assert.False(lookup.IsCompleted, "the lookup answered while B was only checking");
        checking.Open();

        Assert.Equal(written.Id, retry.Id);
        await Expect.AssertAsync(await b, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        HttpResponseMessage found = await lookup;
        Assert.Equal(HttpStatusCode.OK, found.StatusCode);
        Assert.Equal(written.Id, (await ReadAsync<QuestionView>(found)).Id);
        Assert.Equal(1, Hooks.AiCalls);
    }

    [Fact]
    public async Task The_move_from_being_written_to_written_is_never_a_not_found()
    {
        var key = Guid.NewGuid();
        var release = new Gate();
        // The commit is made; the number is not let go yet. A lookup in this moment must see the question or "in progress", never 404.
        Hooks.BeforeRelease = () => release.PassAsync();

        Task<HttpResponseMessage> asking = AskAsync(Fresh(), key);
        await release.ReachedAsync();
        HttpResponseMessage during = await FindAsync(key);
        release.Open();
        QuestionView written = await OkAsync(await asking);

        Assert.Equal(HttpStatusCode.Conflict, during.StatusCode);
        Assert.Equal(written.Id, (await ReadAsync<QuestionView>(await FindAsync(key))).Id);
    }

    [Fact]
    public async Task A_lost_confirmation_of_a_commit_that_was_made_gives_the_written_question_to_the_same_request()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        Hooks.Commit = CommitMode.LoseConfirmation;

        QuestionView view = await OkAsync(await AskAsync(text, key));
        Hooks.Commit = CommitMode.Real;
        QuestionView again = await OkAsync(await AskAsync(text, key));

        Assert.Equal(view.Id, again.Id);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    // ADR 0010, addendum 3, item 1 (GPT's check 20261213-083504-adr.json): the confirmation is lost while COMMIT is still running, so
    // the first look finds no row. The server says the transaction is in progress; the number stays held until it commits.
    [Fact]
    public async Task A_commit_still_running_when_its_confirmation_is_lost_is_waited_for_and_the_AI_is_not_asked_again()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var looked = new Gate();
        var states = new System.Collections.Concurrent.ConcurrentQueue<CommitState>();
        Hooks.Commit = CommitMode.CommitLate;
        Hooks.AfterStatus = Record;

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        HttpResponseMessage meanwhile;
        HttpResponseMessage lookup;
        bool released = false;
        try
        {
            await looked.ReachedAsync();
            Hooks.Commit = CommitMode.Real;
            meanwhile = await AskAsync(text, key);
            lookup = await FindAsync(key);
            Hooks.LateCommit.Open();
            released = true;
        }
        finally
        {
            // Whatever failed above, the first request ends here, before the cleanup and before another test reuses the hooks (standard,
            // section 12; GPT's check 20261215-182619-diff.json): a late commit never let go is rolled back, so the request fails.
            looked.Open();
            if (!released)
            {
                // The commit mode stays CommitLate until the first request has ended: whenever it reaches its commit, the abandoned late
                // commit rolls it back, so it cannot write after the cleanup (GPT's check 20261215-184603-diff.json). A request still
                // running after this is reported, not left behind: the test fails with it.
                await Hooks.AbandonLateCommitAsync();
                Task ended = await Task.WhenAny(asking, Task.Delay(TimeSpan.FromSeconds(30), CancellationToken.None));
                Assert.True(ended == asking, "the first request did not end after its late commit was rolled back");
                await Hooks.AbandonLateCommitAsync();
            }
        }

        await Hooks.LateCommitted!.WaitAsync(TimeSpan.FromSeconds(30), TestContext.Current.CancellationToken);
        QuestionView written = await OkAsync(await asking);

        // The status is asked only while the row is not visible; once the late commit lands, the row settles the wait (it is read first).
        // "Committed" may still be seen once if the commit lands between the row read and the status query.
        Assert.Equal(CommitState.InProgress, states.First());
        await Expect.AssertAsync(meanwhile, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        Assert.Equal(HttpStatusCode.Conflict, lookup.StatusCode);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
        Assert.Equal(written.Id, (await ReadAsync<QuestionView>(await FindAsync(key))).Id);

        Task Record(CommitState state, int look)
        {
            states.Enqueue(state);
            return look == 1 ? looked.PassAsync() : Task.CompletedTask;
        }
    }

    [Fact]
    public async Task A_lost_commit_that_was_not_made_is_a_failure_and_the_repeat_is_in_progress_meanwhile_and_asks_again_afterwards()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var reading = new Gate();
        Hooks.Commit = CommitMode.FailBeforeCommit;
        // The look that learns the outcome of the commit (the status of the transaction, which the server reports aborted) is stopped.
        Hooks.AfterStatus = (_, look) => look == 1 ? reading.PassAsync() : Task.CompletedTask;

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await reading.ReachedAsync();
        Hooks.AfterStatus = null;
        Hooks.Commit = CommitMode.Real;
        HttpResponseMessage meanwhile = await AskAsync(text, key);
        HttpResponseMessage lookup = await FindAsync(key);
        reading.Open();
        HttpResponseMessage failed = await asking;

        await Expect.AssertAsync(meanwhile, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        Assert.Equal(HttpStatusCode.Conflict, lookup.StatusCode);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.Equal(0, await CountAsync("question", $"submission_id = '{key}'"));
        Assert.Equal(HttpStatusCode.NotFound, (await FindAsync(key)).StatusCode);

        QuestionView again = await OkAsync(await AskAsync(text, key));

        Assert.True(again.Id > 0);
        Assert.Equal(2, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }
}
