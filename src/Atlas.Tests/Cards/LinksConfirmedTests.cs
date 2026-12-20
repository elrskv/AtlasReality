using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary><c>confirmed</c> of the proposed ways, written and read (spec B004, criterion 2): the target is not made by the AI.</summary>
public sealed class LinksConfirmedTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_way_is_confirmed_when_its_target_comes_from_a_dump_or_the_author_and_not_when_the_AI_made_it()
    {
        int star = await StarAsync();
        string byAuthor = await TitleAsync(await KnowledgeAsync("Знание автора", "author"));
        string byAi = await TitleAsync(await KnowledgeAsync("Знание ИИ", "ai"));
        string fresh = "Новое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(LinksAnswer(
            (Star, "structure", "состоит из", "Из света."),
            (byAuthor, "history", "восходит к", "Из записей автора."),
            (byAi, "explanation", "объясняется", "Выдумано раньше."),
            (fresh, "kinship_dispute", "родственно", "Новое имя.")));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));
        KnowledgeView read = await ReadKnowledgeAsync(star);

        Dictionary<string, bool> expected = new() { [Star] = true, [byAuthor] = true, [byAi] = false, [fresh] = false };
        Assert.Equal(expected, written.Ways.ToDictionary(w => w.Name, w => w.Confirmed));
        Assert.Equal(expected, read.Ways.ToDictionary(w => w.Name, w => w.Confirmed));
    }
}
