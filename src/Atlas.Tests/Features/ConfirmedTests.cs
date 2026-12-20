using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Npgsql;

namespace Atlas.Tests.Features;

/// <summary><c>confirmed</c> of a way (spec B004, criterion 2): its target's origin is not <c>ai</c>.</summary>
public sealed class ConfirmedTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Theory]
    [InlineData("wikipedia", true)]
    [InlineData("author", true)]
    [InlineData("ai", false)]
    public async Task A_proposed_way_is_confirmed_unless_its_target_is_made_by_the_ai(string origin, bool confirmed)
    {
        int target = await SeedProposedAsync(origin);

        KnowledgeView view = await GetAsync(await IdOfAsync("Свет"));

        Assert.Equal(target, Assert.Single(view.Ways).To);
        Assert.Equal(confirmed, view.Ways[0].Confirmed);
    }

    [Fact]
    public async Task The_ways_of_the_rule_say_confirmed_by_the_origin_of_their_targets()
    {
        KnowledgeView view = await GetAsync(await IdOfAsync("Свет"));

        Assert.NotEmpty(view.Ways);
        await AssertConfirmedByOriginAsync(view.Ways);
    }

    [Fact]
    public async Task The_links_of_a_card_say_confirmed_by_the_origin_of_their_targets()
    {
        KnowledgeView view = await GetAsync(await IdOfAsync("Энтропия"));

        Assert.NotEmpty(view.Card!.Links);
        await AssertConfirmedByOriginAsync(view.Card.Links);
        await AssertConfirmedByOriginAsync(view.Ways);
    }

    private async Task AssertConfirmedByOriginAsync(IReadOnlyList<Way> ways)
    {
        foreach (Way way in ways)
        {
            string origin = await ScalarAsync<string>("SELECT origin FROM atlas.knowledge WHERE id = $1", way.To);
            Assert.Equal(origin != "ai", way.Confirmed);
        }
    }

    private async Task<int> SeedProposedAsync(string origin)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        int target = await LinkSeed.KnowledgeAsync(connection, origin, Ct);
        await LinkSeed.LinksAsync(connection, await IdOfAsync("Свет"), "links", [target], Ct);
        return target;
    }

    private async Task<KnowledgeView> GetAsync(int id) => await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{id}", Ct));
}
