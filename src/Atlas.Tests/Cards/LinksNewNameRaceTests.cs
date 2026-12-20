using Atlas.Application.Features.Cards;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// A name that no knowledge has becomes one once, however many proposals or cards meet it together (plan B004, finding 2). The two
/// requests are held before their transactions and let go together, so both have read the same state before either writes.
/// </summary>
public sealed class LinksNewNameRaceTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Two_stars_that_propose_the_same_new_name_at_once_make_one_knowledge_and_both_links_lead_to_it()
    {
        int first = await StarAsync();
        int second = await StarAsync();
        string name = "Общее" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(GoodLinks(name));
        var barrier = new PairBarrier();
        Hooks.BeforeBegin = barrier.ArriveAsync;

        Task<HttpResponseMessage> a = ProposeAsync(first);
        Task<HttpResponseMessage> b = ProposeAsync(second);
        WrittenKnowledgeView one = await ReadAsync<WrittenKnowledgeView>(await a);
        WrittenKnowledgeView two = await ReadAsync<WrittenKnowledgeView>(await b);

        Assert.True(barrier.BothArrived, "the two proposals were not held together");
        Assert.Equal(1, await CountAsync("knowledge", $"title = '{name}'"));
        Assert.Equal(1, await CountAsync("name", $"norm = atlas.norm('{name}')"));
        Assert.Equal(one.Ways.Single(w => w.Name == name).To, two.Ways.Single(w => w.Name == name).To);
    }

    [Fact]
    public async Task A_proposal_and_a_card_of_another_star_that_meet_the_same_new_name_make_one_knowledge()
    {
        int star = await StarAsync();
        int gravity = await IdOfAsync("Гравитация");
        string name = "Общее" + Guid.NewGuid().ToString("N");
        string links = GoodLinks(name);
        string card = CardAnswer(
            $"Об этом знании говорят и [[Фотон|фотоны]], и [[{name}]].",
            ("Фотон", "structure", "состоит из", "Один."),
            ("Оптика", "application", "изучается в", "Два."),
            ("Скорость света", "explanation", "имеет предел", "Три."),
            (name, "kinship_dispute", "родственно", "Выдуманная связь для проверки."));
        Hooks.Answer = request => request.Purpose == "links" ? links : request.Purpose == "card" ? card : null;
        var barrier = new PairBarrier();
        Hooks.BeforeBegin = barrier.ArriveAsync;

        Task<HttpResponseMessage> proposing = ProposeAsync(star);
        Task<HttpResponseMessage> writing = WriteCardAsync(gravity);
        WrittenKnowledgeView proposed = await ReadAsync<WrittenKnowledgeView>(await proposing);
        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await writing);

        Assert.True(barrier.BothArrived, "the proposal and the card were not held together");
        Assert.Equal(1, await CountAsync("knowledge", $"title = '{name}'"));
        Assert.Equal(proposed.Ways.Single(w => w.Name == name).To, written.Card!.Links.Single(w => w.Name == name).To);
    }
}
