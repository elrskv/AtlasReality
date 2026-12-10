using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 11: two sessions enter one new star at once; the visit is written once (one insert with a conflict clause).</summary>
public sealed class VisitRaceTests(TestDatabase database, VisitGateFactory factory)
    : ScenarioTest(database, factory), IClassFixture<VisitGateFactory>
{
    [Fact]
    public async Task Two_sessions_entering_one_star_at_once_write_one_visit_and_one_of_them_is_first()
    {
        int star = await UnvisitedAsync();
        factory.Arm();
        using HttpClient other = factory.CreateClient();

        // Both inserts meet at the gate and go out together.
        Task<HttpResponseMessage> first = Client.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        Task<HttpResponseMessage> second = other.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        await Task.WhenAll(first, second);

        Arrival[] arrivals = [await ReadAsync<Arrival>(await first), await ReadAsync<Arrival>(await second)];
        Assert.Single(arrivals, a => a.FirstVisit);
        Assert.Equal(1, await VisitsOfAsync(star));
    }
}
