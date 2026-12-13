using System.Net;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Cards;

/// <summary>A recorded answer slower than the limit of the gateway ends a card with ai-timeout at 180 seconds (finding 11).</summary>
public sealed class CardReplayDeadlineTests(TestDatabase database, ReplayClockFactory factory)
    : ScenarioTest(database, factory), IClassFixture<ReplayClockFactory>
{
    [Fact]
    public async Task The_answer_of_185_seconds_is_cut_at_180_by_the_gateway()
    {
        int water = await IdOfAsync("Вода");
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        Task<HttpResponseMessage> writing = Client.PostAsync($"/api/knowledge/{water}/card", null, Ct);
        await WaitForTimersAsync(2);
        factory.Clock.Advance(TimeSpan.FromSeconds(180));
        HttpResponseMessage response = await writing;

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
    }

    // The gateway has made the timers of its wait (the limit and the delay of the file) before the test moves the clock; the limit of
    // the whole write is the third.
    private async Task WaitForTimersAsync(int count)
    {
        for (int i = 0; i < 500 && factory.Clock.CreatedTimers < count; i++)
        {
            await Task.Delay(10, Ct);
        }

        Assert.True(factory.Clock.CreatedTimers >= count, "the gateway did not start its wait");
    }
}
