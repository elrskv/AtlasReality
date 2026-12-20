using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Readers;
using Atlas.Tests.Infrastructure;
using Npgsql;

namespace Atlas.Tests.Features;

/// <summary>
/// The ways of a star without a card (spec B004, criteria 2, 4, 7): the links proposed for it, else the first-ways rule. A trace of a
/// probe (a live link of another generation) is not a proposal.
/// </summary>
public sealed class ProposedWaysReadTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task Proposed_links_of_a_star_without_a_card_are_its_ways_in_the_order_written()
    {
        int light = await IdOfAsync("Свет");
        int[] targets = await TargetsAsync("wikipedia", "ai", "author");
        await SeedAsync(light, "links", targets);

        KnowledgeView view = await GetAsync(light);

        Assert.Null(view.Card);
        Assert.Equal(targets, view.Ways.Select(w => w.To));
        Assert.Equal([true, false, true], view.Ways.Select(w => w.Confirmed));
        Assert.All(view.Ways, w => Assert.NotNull(w.Family));
        Assert.False(view.LinksWriting);
        Assert.False(view.CardWriting);
    }

    [Fact]
    public async Task A_trace_of_a_probe_is_not_a_way_and_the_ways_of_the_rule_are_returned()
    {
        int light = await IdOfAsync("Свет");
        int[] targets = await TargetsAsync("wikipedia", "ai");
        await SeedAsync(light, "route", targets);

        KnowledgeView view = await GetAsync(light);

        Assert.Null(view.Card);
        Assert.Equal(KnowledgeReader.FirstWays, view.Ways.Count);
        Assert.All(view.Ways, w => Assert.Null(w.Family));
        Assert.DoesNotContain(view.Ways, w => targets.Contains(w.To));
    }

    [Fact]
    public async Task A_retired_proposed_link_is_not_a_way()
    {
        int light = await IdOfAsync("Свет");
        int[] targets = await TargetsAsync("wikipedia", "ai");
        List<int> links = await SeedAsync(light, "links", targets);
        await ScalarAsync<int>("UPDATE atlas.link SET retired_at = now() WHERE id = $1 RETURNING id", links[0]);

        KnowledgeView view = await GetAsync(light);

        Assert.Equal([targets[1]], view.Ways.Select(w => w.To));
    }

    private async Task<int[]> TargetsAsync(params string[] origins)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        List<int> ids = [];
        foreach (string origin in origins)
        {
            ids.Add(await LinkSeed.KnowledgeAsync(connection, origin, Ct));
        }

        return [.. ids];
    }

    private async Task<List<int>> SeedAsync(int star, string purpose, int[] targets)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        return await LinkSeed.LinksAsync(connection, star, purpose, targets, Ct);
    }

    private async Task<KnowledgeView> GetAsync(int id) => await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{id}", Ct));
}
