using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The ways a card has already, as "more" counts them (spec B003, UC-5; findings of the fourth GPT check): a target that was merged
/// after the link was made is the knowledge it went into, and the room up to eight ways is counted by the live rows of links.
/// </summary>
public sealed class MoreHeldLinksTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_target_merged_after_the_link_was_made_is_not_linked_again_through_the_knowledge_it_went_into(bool retired)
    {
        int light = await IdOfAsync(Star);
        string tag = Guid.NewGuid().ToString("N");
        string oldName = "СлитоеПозже" + tag;
        string newName = "ПринявшееСлияние" + tag;
        int old = await ScalarAsync<int>($"INSERT INTO atlas.knowledge (title, origin) VALUES ('{oldName}', 'ai') RETURNING id");
        int into = await ScalarAsync<int>($"INSERT INTO atlas.knowledge (title, origin) VALUES ('{newName}', 'ai') RETURNING id");
        await NameAsync(old, oldName);
        await NameAsync(into, newName);
        AnswerCardAndMore(
            CardAnswer(
                "Об этом знании говорят [[Фотон|фотоны]].",
                (oldName, "structure", "включает", "Один."),
                ("Фотон", "structure", "состоит из", "Два.")),
            MoreAnswerJson("Ещё одно о свете.", (newName, "structure", "включает", "Три.")));
        await WriteCardAsync(light);
        if (retired)
        {
            await ScalarAsync<long>($"""
                WITH changed AS (UPDATE atlas.link SET retired_at = now() WHERE from_id = {light} AND to_id = {old} RETURNING 1)
                SELECT count(*) FROM changed
                """);
        }

        await ScalarAsync<long>($"""
            WITH changed AS (UPDATE atlas.knowledge SET merged_into_id = {into} WHERE id = {old} RETURNING 1)
            SELECT count(*) FROM changed
            """);

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{light}/card/more", null, Ct);

        Assert.True(response.IsSuccessStatusCode);
        Assert.Equal(1, await CountAsync("link", $"from_id = {light} AND to_id = {old}"));
        Assert.Equal(0, await CountAsync("link", $"from_id = {light} AND to_id = {into}"));
        Assert.Equal(2, await CountAsync("description", $"knowledge_id = {light}"));
    }

    [Fact]
    public async Task The_room_up_to_eight_is_counted_by_the_live_rows_of_links_not_by_their_targets()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(
            SixLinks(),
            MoreAnswerJson(
                "Ещё свет несёт [[Энергия|энергию]].",
                ("Энергия", "structure", "несёт", "Свет переносит энергию."),
                ("Земля", "application", "освещает", "Свет освещает Землю.")));
        await WriteCardAsync(light);
        // Two of the six targets have a second live way, of another kind: eight rows, six targets.
        await ScalarAsync<long>($"""
            WITH doubled AS (
                INSERT INTO atlas.link (from_id, to_id, kind_id, origin, generation_id)
                SELECT l.from_id, l.to_id, (SELECT min(k.id) FROM atlas.link_kind k WHERE k.id <> l.kind_id), l.origin, l.generation_id
                FROM atlas.link l WHERE l.from_id = {light} AND l.retired_at IS NULL ORDER BY l.id LIMIT 2
                RETURNING 1)
            SELECT count(*) FROM doubled
            """);
        Assert.Equal(8, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{light}/card/more", null, Ct);

        Assert.True(response.IsSuccessStatusCode);
        Assert.Equal(2, await CountAsync("description", $"knowledge_id = {light}"));
        Assert.Equal(8, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
    }

    private Task<int> NameAsync(int knowledgeId, string name)
    {
        return ScalarAsync<int>(
            $"INSERT INTO atlas.name (knowledge_id, name, norm, source) " +
            $"VALUES ({knowledgeId}, '{name}', atlas.norm('{name}'), 'ai') RETURNING id");
    }

    // Six ways to articles the test copy has.
    private static string SixLinks()
    {
        return CardAnswer(
            GoodDescription,
            ("Электромагнитное излучение", "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."),
            ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
            ("Время", "explanation", "замедляется", "Время зависит от скорости."));
    }
}
