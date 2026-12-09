using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using Atlas.Service.Features.Questions;
using Atlas.Service.Features.Sky;
using Atlas.Service.Features.Travel;
using Atlas.Service.Tests.Infrastructure;

namespace Atlas.Service.Tests.Features;

/// <summary>Scenarios 4 and 5 (criterion 11): flights, the step back, the visit row and the sky.</summary>
public sealed class TrailTests(TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_new_session_stands_nowhere_and_has_nothing_behind()
    {
        Assert.Equal(new TrailView(null, null), await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));

        var back = await Client.PostAsync("/api/trail/back", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, back.StatusCode);
        Assert.Equal("nothing-behind", await ProblemTypeAsync(back));
    }

    [Fact]
    public async Task The_first_entry_writes_one_visit_and_the_next_ones_do_not()
    {
        var light = await IdOfAsync("Свет");
        var before = await VisitsOfAsync(light);

        var first = await FlyAsync(light);
        var again = await FlyAsync(await IdOfAsync("Фотон"));
        var back = await FlyAsync(light);

        Assert.Equal(before == 0, first.FirstVisit);
        Assert.Equal(light, first.Knowledge.Id);
        Assert.False(back.FirstVisit);
        Assert.Equal(1, await VisitsOfAsync(light));
        Assert.Equal(new TrailView(light, again.Knowledge.Id), back.Trail);
    }

    [Fact]
    public async Task Two_flights_at_once_to_a_new_star_write_one_visit()
    {
        var star = await UnvisitedAsync();
        using var other = Factory.CreateClient();

        // Both requests leave before either answer is awaited.
        var first = Client.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        var second = other.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        await Task.WhenAll(first, second);
        var arrivals = new[] { await ReadAsync<Arrival>(await first), await ReadAsync<Arrival>(await second) };

        Assert.Single(arrivals, a => a.FirstVisit);
        Assert.Equal(1, await VisitsOfAsync(star));
    }

    [Fact]
    public async Task Back_returns_to_the_star_before()
    {
        var light = await IdOfAsync("Свет");
        var photon = await IdOfAsync("Фотон");
        await FlyAsync(light);
        await FlyAsync(photon);

        var back = await ReadAsync<Arrival>(await Client.PostAsync("/api/trail/back", null, Ct));

        Assert.Equal(new TrailView(light, null), back.Trail);
        Assert.Equal(light, back.Knowledge.Id);
        Assert.False(back.FirstVisit);
        Assert.Equal(back.Trail, await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));
        Assert.Equal(HttpStatusCode.Conflict, (await Client.PostAsync("/api/trail/back", null, Ct)).StatusCode);
    }

    [Fact]
    public async Task A_flight_to_an_unknown_knowledge_is_not_found()
    {
        var response = await Client.PostAsJsonAsync("/api/trail/flights", new { to = 2_000_000_000 }, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(new TrailView(null, null), await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));
    }

    [Fact]
    public async Task The_sky_has_the_constellation_of_a_question_its_stars_and_where_the_traveller_stands()
    {
        var asked = await ReadAsync<QuestionView>(await Client.PostAsJsonAsync("/api/questions", new { question = "Отчего бывают приливы?" }, Ct));
        var moon = asked.Route.Single(s => s.Name == "Луна").KnowledgeId;
        await FlyAsync(moon);

        var clock = Stopwatch.StartNew();
        var sky = await ReadAsync<SkySnapshot>(await Client.GetAsync("/api/sky", Ct));
        TestContext.Current.SendDiagnosticMessage($"The whole sky: {sky.Constellations.Count} constellations, {sky.Stars.Count} stars, {clock.ElapsedMilliseconds} ms.");

        var constellation = Assert.Single(sky.Constellations, c => c.QuestionId == asked.Id);
        Assert.Equal(asked.Route.Select(s => s.KnowledgeId), constellation.Steps);
        var stars = sky.Stars.ToDictionary(s => s.Id);
        Assert.All(constellation.Steps, id => Assert.True(stars.ContainsKey(id)));
        Assert.True(stars[moon].Visited);
        Assert.Equal("Луна", stars[moon].Name);
        Assert.NotNull(stars[moon].LargeArea);
        Assert.Equal(moon, sky.StandingAt);
        Assert.Equal(sky.Stars.Count, stars.Count);
    }

    private async Task<Arrival> FlyAsync(int to) => await ReadAsync<Arrival>(await Client.PostAsJsonAsync("/api/trail/flights", new { to }, Ct));
}
