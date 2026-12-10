using System.Net;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 15e: two flights of one session at once; the trail keeps both steps, not the last write only.</summary>
public sealed class TrailRaceTests(TestDatabase database, TrailGateFactory factory)
    : ScenarioTest(database, factory), IClassFixture<TrailGateFactory>
{
    [Fact]
    public async Task Two_flights_of_one_session_at_once_leave_both_steps_in_the_trail()
    {
        int start = await IdOfAsync("Свет");
        int a = await UnvisitedAsync(0);
        int b = await UnvisitedAsync(1);
        // The session gets its cookie with the first flight: a request without one has no queue (a new session has no rival).
        await FlyAsync(start);
        factory.Arm();

        Task<HttpResponseMessage> first = Client.PostAsJsonAsync("/api/trail/flights", new { to = a }, Ct);
        Task<HttpResponseMessage> second = Client.PostAsJsonAsync("/api/trail/flights", new { to = b }, Ct);
        await Task.WhenAll(first, second);

        Assert.Equal(HttpStatusCode.OK, (await first).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await second).StatusCode);
        TrailView trail = await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct));
        // Both flights are in the trail, one after the other, on top of the first star.
        Assert.Equal(new HashSet<int> { a, b }, new HashSet<int> { trail.StandingAt!.Value, trail.CameFrom!.Value });
        Arrival back = await ReadAsync<Arrival>(await Client.PostAsync("/api/trail/back", null, Ct));
        Arrival backAgain = await ReadAsync<Arrival>(await Client.PostAsync("/api/trail/back", null, Ct));
        Assert.Equal(trail.CameFrom, back.Knowledge.Id);
        Assert.Equal(start, backAgain.Knowledge.Id);
    }

    private async Task FlyAsync(int to) =>
        await ReadAsync<Arrival>(await Client.PostAsJsonAsync("/api/trail/flights", new { to }, Ct));
}
