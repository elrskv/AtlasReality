using System.Text.Json.Nodes;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>Writing a card (spec B003, UC-1; criteria 2, 3, 4, 13).</summary>
public sealed class CardTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Writes_card()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        Assert.Equal(light, written.Id);
        Assert.False(written.Dry);
        Assert.False(written.CardWriting);
        WrittenCardView card = Assert.IsType<WrittenCardView>(written.Card);
        Assert.Equal("Свет — это излучение, которое видит глаз; его частицы — фотоны. Изучает свет Оптика.", card.Description);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(CardCheck.Pending, card.Check);
        Assert.Equal(4, card.Links.Count);
        Assert.Equal(card.Links.Select(l => l.To), written.Ways.Select(w => w.To));
        Assert.Equal(1, Hooks.CallsOf("card"));
    }

    [Fact]
    public async Task The_answer_of_the_write_is_what_GET_gives_afterwards()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());

        HttpResponseMessage posted = await WriteCardAsync(light);
        JsonNode written = Parse(await posted.Content.ReadAsStringAsync(Ct));
        JsonNode read = Parse(await (await GetAsync(light)).Content.ReadAsStringAsync(Ct));

        Assert.False(written["dry"]!.GetValue<bool>());
        written.AsObject().Remove("dry");
        Assert.True(JsonNode.DeepEquals(written, read), $"POST: {written}\nGET: {read}");
        Assert.Equal(8, read["cardWritingP50Seconds"]!.GetValue<double>());
        Assert.Equal("pending", read["card"]!["check"]!.GetValue<string>());
    }

    [Fact]
    public async Task The_card_is_stored_with_its_links_claims_and_reconciliation()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());

        await WriteCardAsync(light);

        Assert.Equal(1, await CountAsync("generation", $"purpose = 'card' AND knowledge_id = {light}"));
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {light} AND is_current"));
        Assert.Equal(4, await CountAsync("link l JOIN atlas.claim c ON c.link_id = l.id", $"l.from_id = {light} AND l.retired_at IS NULL"));
        // One row for each name of a saved link and one for each name marked in the text
        Assert.Equal(4, await Reconciled(light, "link"));
        Assert.Equal(3, await Reconciled(light, "description"));
        Assert.Equal(4, await CountAsync("link", $"from_id = {light} AND origin IN ('article', 'both')"));
    }

    [Fact]
    public async Task A_link_over_the_sixth_is_not_stored_and_leaves_no_reconciliation_row()
    {
        int light = await IdOfAsync(Star);
        (string To, string Family, string Kind, string Claim)[] eight =
        [
            ("Электромагнитное излучение", "structure", "является видом", "Один."),
            ("Фотон", "structure", "состоит из", "Два."),
            ("Скорость света", "explanation", "имеет предел", "Три."),
            ("Оптика", "application", "изучается в", "Четыре."),
            ("Ультрафиолетовое излучение", "structure", "включает", "Пять."),
            ("Длина волны", "explanation", "описывается", "Шесть."),
            ("Нанометр", "application", "измеряется в", "Семь."),
            ("Глаз человека", "application", "воспринимается", "Восемь."),
        ];
        AnswerCardWith(CardAnswer("Свет — [[Фотон|фотоны]] и волны.", eight));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        Assert.Equal(6, written.Card!.Links.Count);
        Assert.Equal(6, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
        Assert.Equal(0, await CountAsync("reconciliation", $"context = 'link' AND said IN ('Нанометр', 'Глаз человека')"));
    }

    [Fact]
    public async Task The_marked_words_are_the_mentions_and_each_points_at_its_knowledge()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        WrittenCardView card = written.Card!;
        string[] words = [.. card.Mentions.Select(m => card.Description.Substring(m.Start, m.Length))];
        Assert.Equal(["излучение", "фотоны", "Оптика"], words);
        Assert.Equal(
            [await IdOfAsync("Электромагнитное излучение"), await IdOfAsync("Фотон"), await IdOfAsync("Оптика")],
            card.Mentions.Select(m => m.To));
    }

    [Fact]
    public async Task A_repeated_request_is_the_same_card_and_asks_nobody_and_writes_nothing()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        JsonNode first = Parse(await (await WriteCardAsync(light)).Content.ReadAsStringAsync(Ct));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        JsonNode second = Parse(await (await WriteCardAsync(light)).Content.ReadAsStringAsync(Ct));

        Assert.True(JsonNode.DeepEquals(first, second));
        Assert.Equal(1, Hooks.CallsOf("card"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_knowledge_without_an_article_gets_a_card_whose_links_are_all_the_AIs_own()
    {
        // A knowledge the AI named that no article has, made by the test: no start of an article, no candidates.
        int named = await ScalarAsync<int>("""
            WITH k AS (INSERT INTO atlas.knowledge (title, origin) VALUES ('Выдуманное знание без статьи для карточки', 'ai') RETURNING id)
            SELECT id FROM k
            """);
        static object Own(string to, string family, string kind, string claim) =>
            new { to, family, kind, claim, status = "theory", source = "own" };
        object[] own =
        [
            Own("Фотон", "structure", "состоит из", "Состоит из фотонов."),
            Own("Оптика", "application", "изучается в", "Изучает оптика."),
        ];
        AnswerCardWith(System.Text.Json.JsonSerializer.Serialize(new { description = "Знание о [[Фотон|фотонах]].", links = own }));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(named));

        Assert.Null(written.ArticleStart);
        Assert.Equal(0, written.FogCount);
        WrittenCardView card = Assert.IsType<WrittenCardView>(written.Card);
        Assert.Equal(CardCheck.Pending, card.Check);
        int[] targets = [await IdOfAsync("Фотон"), await IdOfAsync("Оптика")];
        Assert.Equal(targets.Order(), card.Links.Select(l => l.To!.Value).Order());
        Assert.Equal(card.Links, written.Ways);
        Assert.Equal(2, await CountAsync("link", $"from_id = {named} AND retired_at IS NULL AND origin = 'ai'"));
        Assert.Equal(0, await CountAsync("link", $"from_id = {named} AND origin <> 'ai'"));
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(named));
        Assert.Equal(card.Links.Select(l => l.To!.Value), read.Ways.Select(w => w.To));
    }

    private static JsonNode Parse(string json) => JsonNode.Parse(json)!;

    // The reconciliation rows of the call that wrote the current description of the knowledge, in one context.
    private Task<long> Reconciled(int knowledgeId, string context)
    {
        return CountAsync(
            "reconciliation r JOIN atlas.description d ON d.generation_id = r.generation_id",
            $"d.knowledge_id = {knowledgeId} AND d.is_current AND r.context = '{context}'");
    }
}
