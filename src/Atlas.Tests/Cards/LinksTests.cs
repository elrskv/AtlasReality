using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>Proposing the links of a star outside the register (spec B004, UC-1; criterion 1).</summary>
public sealed class LinksTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Proposes_links_with_family_kind_and_claim_and_no_card()
    {
        int star = await StarAsync();
        string name = "Новое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(GoodLinks(name));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(star, written.Id);
        Assert.False(written.Dry);
        Assert.False(written.CardWriting);
        Assert.False(written.LinksWriting);
        Assert.Null(written.Card);
        Assert.Equal(4, written.Ways.Count);
        Assert.All(written.Ways, w => Assert.False(
            string.IsNullOrEmpty(w.Family) || string.IsNullOrEmpty(w.Label) || string.IsNullOrEmpty(w.Claim) || w.Status is null));
        Assert.Equal("является видом", written.Ways[0].Label);
        Assert.Equal(EpistemicStatus.Established, written.Ways[0].Status);
        Assert.Equal(1, Hooks.CallsOf("links"));
    }

    [Fact]
    public async Task The_links_are_stored_with_their_claims_and_reconciliation_and_all_come_from_the_ai()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));

        await ProposeAsync(star);

        string call = $"g.purpose = 'links' AND g.prompt_version = 'product-links-1' AND g.knowledge_id = {star}";
        Assert.Equal(1, await CountAsync("generation g", call));
        Assert.Equal(0, await CountAsync("generation", $"purpose = 'card' AND knowledge_id = {star}"));
        Assert.Equal(0, await CountAsync("description", $"knowledge_id = {star}"));
        Assert.Equal(4, await LiveLinksAsync(star));
        Assert.Equal(
            4, await CountAsync("claim c JOIN atlas.link l ON l.id = c.link_id", $"l.from_id = {star} AND c.verification = 'ai_created'"));
        Assert.Equal(
            4, await CountAsync("reconciliation r JOIN atlas.generation g ON g.id = r.generation_id", $"{call} AND r.context = 'link'"));
        Assert.Equal(4, await CountAsync("link", $"from_id = {star} AND origin = 'ai'"));
    }

    [Fact]
    public async Task The_reading_afterwards_gives_the_same_ways_and_no_card()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));
        KnowledgeView read = await ReadKnowledgeAsync(star);

        Assert.Null(read.Card);
        Assert.False(read.LinksWriting);
        Assert.Equal(written.Ways.Count, read.Ways.Count);
        for (int i = 0; i < read.Ways.Count; i++)
        {
            Way way = read.Ways[i];
            WrittenWay posted = written.Ways[i];
            Assert.Equal((posted.To, posted.Name, posted.Family, posted.Label, posted.Claim, posted.Status, posted.Confirmed),
                (way.To, way.Name, way.Family, way.Label, way.Claim, way.Status, way.Confirmed));
        }
    }

    [Fact]
    public async Task An_answer_with_one_usable_link_writes_that_one()
    {
        int star = await StarAsync();
        AnswerLinksWith(LinksAnswer(
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Оптика", "no_such_family", "изучается в", "Неизвестное семейство."),
            ("Скорость света", "explanation", "", "Пустой вид.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal("Фотон", Assert.Single(written.Ways).Name);
        Assert.Equal(1, await LiveLinksAsync(star));
        Assert.Equal(1, await CountAsync("claim c JOIN atlas.link l ON l.id = c.link_id", $"l.from_id = {star}"));
    }
}
