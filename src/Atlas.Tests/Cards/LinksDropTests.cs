using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The selection of the proposed links (spec B004, criterion 5): repeats, the star itself, the limit, nothing usable.</summary>
public sealed class LinksDropTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Two_names_of_one_knowledge_are_one_link()
    {
        int star = await StarAsync();
        int target = await KnowledgeAsync("Цель с двумя именами", "ai");
        string other = "Другое имя " + Guid.NewGuid().ToString("N");
        await ScalarAsync<int>(
            $"INSERT INTO atlas.name (knowledge_id, name, norm, source) VALUES ({target}, $1, atlas.norm($1), 'ai') RETURNING id", other);
        AnswerLinksWith(LinksAnswer(
            (await TitleAsync(target), "structure", "состоит из", "Первое имя."),
            (other, "history", "восходит к", "Второе имя."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(2, written.Ways.Count);
        Assert.Single(written.Ways, w => w.To == target);
        Assert.Equal(2, await LiveLinksAsync(star));
    }

    [Fact]
    public async Task The_name_of_the_star_itself_is_dropped()
    {
        int star = await StarAsync();
        AnswerLinksWith(LinksAnswer(
            (await TitleAsync(star), "structure", "состоит из", "Сам с собой."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal("Фотон", Assert.Single(written.Ways).Name);
        Assert.Equal(0, await CountAsync("link", $"from_id = {star} AND to_id = {star}"));
    }

    [Fact]
    public async Task A_sixth_target_is_not_stored_and_leaves_no_reconciliation_row_and_no_knowledge()
    {
        int star = await StarAsync();
        string sixth = "Шестое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(LinksAnswer(
            ("Электромагнитное излучение", "structure", "является видом", "Один."),
            ("Фотон", "structure", "состоит из", "Два."),
            ("Скорость света", "explanation", "имеет предел", "Три."),
            ("Оптика", "application", "изучается в", "Четыре."),
            ("Длина волны", "explanation", "описывается", "Пять."),
            (sixth, "kinship_dispute", "родственно", "Шесть.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(5, written.Ways.Count);
        Assert.Equal(5, await LiveLinksAsync(star));
        Assert.Equal(0, await CountAsync("reconciliation", $"said = '{sixth}'"));
        Assert.Equal(0, await CountAsync("knowledge", $"title = '{sixth}'"));
    }

    [Theory]
    [InlineData("itself")]
    [InlineData("unknown family")]
    [InlineData("no links")]
    public async Task An_answer_with_no_usable_link_is_a_502_and_stores_nothing(string wrong)
    {
        int star = await StarAsync();
        AnswerLinksWith(wrong switch
        {
            "itself" => LinksAnswer((await TitleAsync(star), "structure", "состоит из", "Сам с собой.")),
            "unknown family" => LinksAnswer(("Фотон", "no_such_family", "состоит из", "Нет такого семейства.")),
            _ => LinksAnswer(),
        });
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
        Assert.Equal(before, await AtlasRowsAsync());
    }
}
