using Atlas.Application.Features.Cards;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>A link target that was merged is the knowledge it went into, along the whole chain, before the repeats and the limit.</summary>
public sealed class CardMergedTargetsTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Names_of_a_chain_of_merges_are_one_way_to_the_last_knowledge_and_the_limit_counts_after_that()
    {
        int light = await IdOfAsync(Star);
        string tag = Guid.NewGuid().ToString("N");
        (string first, string second, string last, int final) = await ChainAsync(tag);
        AnswerCardWith(CardAnswer(
            "Об этом знании говорят [[Фотон|фотоны]].",
            (first, "structure", "состоит из", "Один."),
            (second, "structure", "включает", "Два."),
            (last, "structure", "объединяет", "Три."),
            ("Фотон", "structure", "состоит из", "Четыре."),
            ("Оптика", "application", "изучается в", "Пять."),
            ("Скорость света", "explanation", "имеет предел", "Шесть."),
            ("Электромагнитное излучение", "structure", "является видом", "Семь.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        Assert.Equal(5, written.Card!.Links.Count);
        Assert.Equal(final, Assert.Single(written.Card.Links, w => w.To == final).To);
        Assert.Contains(written.Card.Links, w => w.Name == "Электромагнитное излучение");
        Assert.Equal(5, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
        Assert.Equal(
            0,
            await CountAsync(
                "link",
                $"from_id = {light} AND to_id IN (SELECT id FROM atlas.knowledge WHERE merged_into_id IS NOT NULL)"));
    }

    [Fact]
    public async Task A_name_of_a_merged_chain_that_ends_in_the_star_is_the_star_itself_and_is_dropped()
    {
        int light = await IdOfAsync(Star);
        string name = "Слитое" + Guid.NewGuid().ToString("N");
        int merged = await ScalarAsync<int>(
            $"INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ('{name}', 'ai', {light}) RETURNING id");
        await NameAsync(merged, name);
        AnswerCardWith(CardAnswer(
            "Об этом знании говорят [[Фотон|фотоны]].",
            (name, "structure", "включает", "Один."),
            ("Фотон", "structure", "состоит из", "Два.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        Assert.DoesNotContain(written.Card!.Links, w => w.To == light);
        Assert.Single(written.Card.Links);
    }

    // Three knowledge rows with names: the first went into the second, the second into the third.
    private async Task<(string First, string Second, string Last, int Final)> ChainAsync(string tag)
    {
        string last = "ЦепьТретья" + tag;
        string second = "ЦепьВторая" + tag;
        string first = "ЦепьПервая" + tag;
        int final = await ScalarAsync<int>($"INSERT INTO atlas.knowledge (title, origin) VALUES ('{last}', 'ai') RETURNING id");
        int middle = await ScalarAsync<int>(
            $"INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ('{second}', 'ai', {final}) RETURNING id");
        int start = await ScalarAsync<int>(
            $"INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ('{first}', 'ai', {middle}) RETURNING id");
        foreach ((int id, string name) in new[] { (final, last), (middle, second), (start, first) })
        {
            await NameAsync(id, name);
        }

        return (first, second, last, final);
    }

    private Task<int> NameAsync(int knowledgeId, string name)
    {
        return ScalarAsync<int>(
            $"INSERT INTO atlas.name (knowledge_id, name, norm, source) " +
            $"VALUES ({knowledgeId}, '{name}', atlas.norm('{name}'), 'ai') RETURNING id");
    }
}
