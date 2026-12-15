using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 15a, the deadline of 190 seconds (spec B001 1.3, clarifications 17 and 26): the clock of the service is the test's own and
/// moves only when the test moves it.
/// </summary>
public sealed class SubmissionDeadlineTests(TestDatabase database, GatedClockFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedClockFactory>
{
    private readonly ManualTimeProvider _clock = factory.Clock;

    [Fact]
    public async Task A_question_that_runs_out_of_time_is_a_timeout_writes_nothing_and_frees_its_number()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        var asked = new Gate();
        Hooks.AiBefore = (_, ct) => StallAsync(asked, ct);

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await asked.ReachedAsync();
        _clock.Advance(TimeSpan.FromSeconds(189));
        await Task.Delay(100, Ct);
        Assert.False(asking.IsCompleted);
        _clock.Advance(TimeSpan.FromSeconds(1));
        HttpResponseMessage response = await asking;

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await FindAsync(key)).StatusCode);

        // The number is free: a retry asks the AI again and is answered.
        Hooks.AiBefore = null;
        QuestionView again = await OkAsync(await AskAsync(text, key));
        Assert.True(again.Id > 0);
        Assert.Equal(2, Hooks.AiCalls);
    }

    // A dry run has no transaction to commit: the deadline that runs out after the save is still a timeout (GPT's check
    // 20261215-183934-diff.json).
    [Fact]
    public async Task A_dry_question_whose_deadline_runs_out_after_the_save_is_a_timeout()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        Hooks.AfterSave = RunOut;

        HttpResponseMessage response = await AskAsync(Fresh(), Guid.NewGuid(), "?dry=true");

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());

        Task RunOut()
        {
            _clock.Advance(TimeSpan.FromSeconds(190));
            return Task.CompletedTask;
        }
    }

    [Fact]
    public async Task A_question_without_a_number_has_the_same_deadline()
    {
        var asked = new Gate();
        Hooks.AiBefore = (_, ct) => StallAsync(asked, ct);

        Task<HttpResponseMessage> asking = AskAsync(Fresh(), null);
        await asked.ReachedAsync();
        _clock.Advance(TimeSpan.FromSeconds(190));

        await Expect.AssertAsync(
            await asking, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
    }

    [Fact]
    public async Task The_deadline_never_cuts_a_commit_that_has_begun_and_the_number_stays_held_meanwhile()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var committing = new Gate();
        // The hook sees the token the service gives the commit: a commit given the token of the deadline is cancelled with it.
        Hooks.BeforeCommit = ct => committing.PassAsync(ct);

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await committing.ReachedAsync();
        _clock.Advance(TimeSpan.FromSeconds(200));
        // The commit is in flight and the number is held: a retry is told so, and the AI is not asked again.
        HttpResponseMessage meanwhile = await AskAsync(text, key);
        committing.Open();
        QuestionView written = await OkAsync(await asking);
        QuestionView retry = await OkAsync(await AskAsync(text, key));

        await Expect.AssertAsync(meanwhile, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        Assert.Equal(written.Id, retry.Id);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task The_deadline_never_cuts_the_look_that_learns_the_outcome_of_a_lost_commit()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var reading = new Gate();
        Hooks.Commit = CommitMode.LoseConfirmation;
        // The looks: two before the write, then the one that learns the outcome of the commit (the third): it is held.
        Hooks.AfterFind = (_, look) => look == 3 ? reading.PassAsync() : Task.CompletedTask;

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await reading.ReachedAsync();
        _clock.Advance(TimeSpan.FromSeconds(200));
        Hooks.AfterFind = null;
        Hooks.Commit = CommitMode.Real;
        reading.Open();
        QuestionView written = await OkAsync(await asking);
        QuestionView retry = await OkAsync(await AskAsync(text, key));

        Assert.Equal(written.Id, retry.Id);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_deadline_that_runs_out_before_the_commit_begins_stops_the_write_and_frees_the_number()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        // The rows are written, nothing is committed yet, and the 190 seconds run out.
        Hooks.AfterSave = ExpireDeadline;

        HttpResponseMessage response = await AskAsync(text, key);
        Hooks.AfterSave = null;

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await FindAsync(key)).StatusCode);
    }

    [Fact]
    public async Task A_lookup_by_number_waits_five_seconds_for_a_request_that_is_only_checking_and_then_is_in_progress()
    {
        var key = Guid.NewGuid();
        var checking = new Gate();
        // The holder has taken the number and is stopped in its look inside the lock: it is "checking", not "executing".
        Hooks.AfterFind = (_, look) => look == 2 ? checking.PassAsync() : Task.CompletedTask;

        Task<HttpResponseMessage> holder = AskAsync(Fresh(), key);
        await checking.ReachedAsync();
        Task<HttpResponseMessage> lookup = FindAsync(key);
        // The deadline of the holder is one timer; the five seconds of the lookup is the second.
        for (int i = 0; i < 1000 && _clock.PendingTimers < 2; i++)
        {
            await Task.Delay(5, Ct);
        }

        Assert.True(_clock.PendingTimers >= 2, "the lookup did not wait on the clock");
        _clock.Advance(TimeSpan.FromMilliseconds(4999));
        await Task.Delay(100, Ct);
        Assert.False(lookup.IsCompleted);
        _clock.Advance(TimeSpan.FromMilliseconds(1));
        HttpResponseMessage answered = await lookup;

        await Expect.AssertAsync(answered, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        AssertNoStore(answered);
        checking.Open();
        Assert.True((await OkAsync(await holder)).Id > 0);
    }

    private Task ExpireDeadline()
    {
        _clock.Advance(QuestionDeadline.Total);
        return Task.CompletedTask;
    }
}
