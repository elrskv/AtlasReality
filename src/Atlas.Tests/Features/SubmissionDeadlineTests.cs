using System.Net;
using Atlas.Application.Features.Questions;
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
}
