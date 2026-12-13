using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>A name that no knowledge has becomes one (spec B003, criterion 6), once however many cards meet it together.</summary>
public sealed class CardNewNameTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_new_name_in_a_link_becomes_a_knowledge_with_a_number_that_the_reading_knows()
    {
        int light = await IdOfAsync(Star);
        string name = "Новое" + Guid.NewGuid().ToString("N");
        AnswerCardWith(CardWith(name));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        WrittenWay made = Assert.Single(written.Card!.Links, w => w.Name == name);
        Assert.True(made.To > 0);
        KnowledgeView read = await ReadAsync<KnowledgeView>(await GetAsync(made.To!.Value));
        Assert.Equal(KnowledgeOrigin.Ai, read.Origin);
        Assert.Equal(name, read.Name);
    }

    [Fact]
    public async Task Two_cards_that_meet_the_same_new_name_at_once_make_one_knowledge()
    {
        int light = await IdOfAsync(Star);
        int gravity = await IdOfAsync("Гравитация");
        string name = "Общее" + Guid.NewGuid().ToString("N");
        string text = CardWith(name);
        Hooks.Answer = request => request.Purpose == "card" ? text : null;
        var barrier = new PairBarrier();
        Hooks.BeforeBegin = barrier.ArriveAsync;

        Task<HttpResponseMessage> first = WriteCardAsync(light);
        Task<HttpResponseMessage> second = WriteCardAsync(gravity);
        WrittenKnowledgeView a = await ReadAsync<WrittenKnowledgeView>(await first);
        WrittenKnowledgeView b = await ReadAsync<WrittenKnowledgeView>(await second);

        Assert.True(barrier.BothArrived, "the two cards were not held together");
        Assert.Equal(1, await CountAsync("name", $"norm = atlas.norm('{name}')"));
        Assert.Equal(1, await CountAsync("knowledge", $"title = '{name}'"));
        Assert.Equal(a.Card!.Links.Single(w => w.Name == name).To, b.Card!.Links.Single(w => w.Name == name).To);
    }

    // A card with four links to known articles and one to the name; the text names the name too.
    private static string CardWith(string name)
    {
        return CardAnswer(
            $"Об этом знании говорят и [[Фотон|фотоны]], и [[{name}]].",
            ("Фотон", "structure", "состоит из", "Один."),
            ("Оптика", "application", "изучается в", "Два."),
            ("Скорость света", "explanation", "имеет предел", "Три."),
            (name, "kinship_dispute", "родственно", "Выдуманная связь для проверки."));
    }
}
