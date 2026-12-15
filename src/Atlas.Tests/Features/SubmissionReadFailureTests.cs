using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 20 (spec B001 1.4, clarification 31; TD-40): the first read of a repeat fails, and the lock of the numbers says what the
/// number is doing. The failure is made by <see cref="GateHooks.AfterFind"/>, which throws after the look.
/// </summary>
public sealed class SubmissionReadFailureTests(TestDatabase database, GatedFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedFactory>
{
    private static Task Down() => Task.FromException(new InvalidOperationException("The database is down."));

    [Fact]
    public async Task A_lost_commit_and_a_failing_read_give_in_progress_to_the_same_text_and_a_mismatch_to_another()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var reading = new Gate();
        Hooks.Commit = CommitMode.FailBeforeCommit;
        // The look that learns the outcome of the commit is stopped: the number stays "executing" meanwhile.
        Hooks.AfterStatus = (_, look) => look == 1 ? reading.PassAsync() : Task.CompletedTask;

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await reading.ReachedAsync();
        Hooks.AfterStatus = null;
        Hooks.Commit = CommitMode.Real;
        Hooks.AfterFind = (_, _) => Down();
        HttpResponseMessage same = await AskAsync(text, key);
        HttpResponseMessage other = await AskAsync(Fresh("Другой"), key);
        Hooks.AfterFind = null;
        reading.Open();
        HttpResponseMessage failed = await asking;

        await Expect.AssertAsync(same, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        await Expect.AssertAsync(other, (HttpStatusCode)422, "submission-mismatch", "Номер отправки занят", Expect.Any);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(0, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_failing_read_while_the_AI_is_asked_is_in_progress_and_the_AI_is_asked_once()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var asked = new Gate();
        Hooks.AiBefore = (_, ct) => asked.PassAsync(ct);

        Task<HttpResponseMessage> asking = AskAsync(text, key);
        await asked.ReachedAsync();
        Hooks.AfterFind = (_, _) => Down();
        HttpResponseMessage repeat = await AskAsync(text, key);
        Hooks.AfterFind = null;
        asked.Open();
        await OkAsync(await asking);

        await Expect.AssertAsync(repeat, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_failing_read_while_the_number_is_checked_waits_for_the_holder_and_answers_by_what_it_does()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        var checking = new Gate();
        var asked = new Gate();
        // The holder is stopped after its second look, where it holds the number as "checking"; the repeat's look is the third.
        Hooks.AfterFind = (_, look) => look switch
        {
            2 => checking.PassAsync(),
            >= 3 => Down(),
            _ => Task.CompletedTask,
        };
        Hooks.AiBefore = (_, ct) => asked.PassAsync(ct);

        Task<HttpResponseMessage> holder = AskAsync(text, key);
        await checking.ReachedAsync();
        Task<HttpResponseMessage> repeat = AskAsync(text, key);
        await Task.Delay(300, Ct);
        Assert.False(repeat.IsCompleted, "the repeat did not wait for the holder that was only checking");
        checking.Open();
        await asked.ReachedAsync();
        HttpResponseMessage answered = await repeat;
        Hooks.AfterFind = null;
        asked.Open();
        await OkAsync(await holder);

        await Expect.AssertAsync(answered, HttpStatusCode.Conflict, "question-in-progress", "Ответ ещё пишется", Expect.Any);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }

    [Fact]
    public async Task A_failing_read_with_no_one_holding_the_number_is_a_plain_failure_and_takes_no_number()
    {
        var key = Guid.NewGuid();
        string text = Fresh();
        Hooks.AfterFind = (_, _) => Down();

        HttpResponseMessage failed = await AskAsync(text, key);
        Hooks.AfterFind = null;
        // Nothing was held: the same number runs at once.
        QuestionView retry = await OkAsync(await AskAsync(text, key));

        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.True(retry.Id > 0);
        Assert.Equal(1, Hooks.AiCalls);
        Assert.Equal(1, await CountAsync("question", $"submission_id = '{key}'"));
    }
}
