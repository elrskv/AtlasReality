using System.Text.Json.Nodes;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>What a second request for links, or a request for a star that has ways already, does (spec B004, criterion 3).</summary>
public sealed class LinksRepeatTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_second_request_gives_the_same_ways_not_dry_and_asks_nobody_and_writes_nothing()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        JsonNode first = Parse(await (await ProposeAsync(star)).Content.ReadAsStringAsync(Ct));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        JsonNode second = Parse(await (await ProposeAsync(star)).Content.ReadAsStringAsync(Ct));

        Assert.False(second["dry"]!.GetValue<bool>());
        Assert.True(JsonNode.DeepEquals(first["ways"], second["ways"]), $"first: {first["ways"]}\nsecond: {second["ways"]}");
        Assert.Equal(1, Hooks.CallsOf("links"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_star_with_an_article_gets_the_ways_of_the_rule_and_asks_nobody()
    {
        int light = await IdOfAsync(Star);
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(light));
        KnowledgeView read = await ReadKnowledgeAsync(light);

        Assert.NotEmpty(written.Ways);
        AssertSameWays(read.Ways, written.Ways);
        Assert.Equal(0, Hooks.CallsOf("links"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_star_with_a_card_gets_the_card_and_asks_nobody()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        await WriteCardAsync(light);
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(light));
        KnowledgeView read = await ReadKnowledgeAsync(light);

        Assert.NotNull(written.Card);
        Assert.NotEmpty(written.Ways);
        AssertSameWays(read.Ways, written.Ways);
        Assert.Equal(0, Hooks.CallsOf("links"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    private static void AssertSameWays(IReadOnlyList<Way> read, IReadOnlyList<WrittenWay> written)
    {
        Assert.Equal(
            read.Select(w => (w.To, w.Name, w.Family, w.Label, w.Claim, w.Status, w.Confirmed)),
            written.Select(w => (To: w.To!.Value, w.Name, w.Family, w.Label, w.Claim, w.Status, w.Confirmed)));
    }

    private static JsonNode Parse(string json) => JsonNode.Parse(json)!;
}
