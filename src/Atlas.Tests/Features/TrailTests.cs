using System.Diagnostics;
using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Sky;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Scenarios 4 and 5 (criterion 11): flights, the step back, the visit row and the sky.</summary>
public sealed class TrailTests(TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_new_session_stands_nowhere_and_has_nothing_behind()
    {
        Assert.Equal(new TrailView(null, null), await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));

        HttpResponseMessage back = await Client.PostAsync("/api/trail/back", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, back.StatusCode);
        Assert.Equal("nothing-behind", await ProblemTypeAsync(back));
    }

    [Fact]
    public async Task The_first_entry_writes_one_visit_and_the_next_ones_do_not()
    {
        int light = await IdOfAsync("Свет");
        long before = await VisitsOfAsync(light);

        Arrival first = await FlyAsync(light);
        Arrival again = await FlyAsync(await IdOfAsync("Фотон"));
        Arrival back = await FlyAsync(light);

        Assert.Equal(before == 0, first.FirstVisit);
        Assert.Equal(light, first.Knowledge.Id);
        Assert.False(back.FirstVisit);
        Assert.Equal(1, await VisitsOfAsync(light));
        Assert.Equal(new TrailView(light, again.Knowledge.Id), back.Trail);
    }

    [Fact]
    public async Task Two_flights_at_once_to_a_new_star_write_one_visit()
    {
        int star = await UnvisitedAsync();
        using HttpClient other = Factory.CreateClient();

        // Both requests leave before either answer is awaited.
        Task<HttpResponseMessage> first = Client.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        Task<HttpResponseMessage> second = other.PostAsJsonAsync("/api/trail/flights", new { to = star }, Ct);
        await Task.WhenAll(first, second);
        Arrival[] arrivals = new[] { await ReadAsync<Arrival>(await first), await ReadAsync<Arrival>(await second) };

        Assert.Single(arrivals, a => a.FirstVisit);
        Assert.Equal(1, await VisitsOfAsync(star));
    }

    [Fact]
    public async Task Back_returns_to_the_star_before()
    {
        int light = await IdOfAsync("Свет");
        int photon = await IdOfAsync("Фотон");
        await FlyAsync(light);
        await FlyAsync(photon);

        Arrival back = await ReadAsync<Arrival>(await Client.PostAsync("/api/trail/back", null, Ct));

        Assert.Equal(new TrailView(light, null), back.Trail);
        Assert.Equal(light, back.Knowledge.Id);
        Assert.False(back.FirstVisit);
        Assert.Equal(back.Trail, await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));
        Assert.Equal(HttpStatusCode.Conflict, (await Client.PostAsync("/api/trail/back", null, Ct)).StatusCode);
    }

    // The star behind was merged into another after the flight: the traveller arrives at the other one, and the trail says so.
    [Fact]
    public async Task Back_to_a_star_merged_after_the_flight_arrives_at_the_star_it_was_merged_into()
    {
        int light = await IdOfAsync("Свет");
        int photon = await IdOfAsync("Фотон");
        int heir = await UnvisitedAsync();
        int old = await ScalarAsync<int>("INSERT INTO atlas.knowledge (title, origin) VALUES ('Слитая звезда', 'ai') RETURNING id");
        await FlyAsync(light);
        await FlyAsync(old);
        await FlyAsync(photon);
        await ScalarAsync<int>("UPDATE atlas.knowledge SET merged_into_id = $1 WHERE id = $2 RETURNING id", heir, old);

        Arrival back = await ReadAsync<Arrival>(await Client.PostAsync("/api/trail/back", null, Ct));

        Assert.Equal(heir, back.Knowledge.Id);
        Assert.Equal(new TrailView(heir, light), back.Trail);
        Assert.Equal(back.Trail, await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));
    }

    [Fact]
    public async Task A_flight_to_an_unknown_knowledge_is_not_found()
    {
        HttpResponseMessage response = await Client.PostAsJsonAsync("/api/trail/flights", new { to = 2_000_000_000 }, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(new TrailView(null, null), await ReadAsync<TrailView>(await Client.GetAsync("/api/trail", Ct)));
    }

    [Fact]
    public async Task The_sky_has_the_constellation_of_a_question_its_stars_and_where_the_traveller_stands()
    {
        QuestionView asked = await ReadAsync<QuestionView>(
            await Client.PostAsJsonAsync("/api/questions", new { question = "Отчего бывают приливы?" }, Ct));
        int moon = asked.Route.Single(s => s.Name == "Луна").KnowledgeId;
        await FlyAsync(moon);

        var clock = Stopwatch.StartNew();
        SkySnapshot sky = await ReadAsync<SkySnapshot>(await Client.GetAsync("/api/sky", Ct));
        TestContext.Current.SendDiagnosticMessage($"The whole sky: {sky.Constellations.Count} constellations, {sky.Stars.Count} stars, " +
            $"{clock.ElapsedMilliseconds} ms.");

        ConstellationInfo constellation = Assert.Single(sky.Constellations, c => c.QuestionId == asked.Id);
        Assert.Equal(asked.Route.Select(s => s.KnowledgeId), constellation.Steps);
        var stars = sky.Stars.ToDictionary(s => s.Id);
        Assert.All(constellation.Steps, id => Assert.True(stars.ContainsKey(id)));
        Assert.True(stars[moon].Visited);
        Assert.Equal("Луна", stars[moon].Name);
        Assert.NotNull(stars[moon].LargeArea);
        Assert.Equal(moon, sky.StandingAt);
        Assert.Equal(sky.Stars.Count, stars.Count);
    }

    private async Task<Arrival> FlyAsync(int to)
    {
        return await ReadAsync<Arrival>(
            await Client.PostAsJsonAsync("/api/trail/flights", new { to }, Ct));
    }
}
