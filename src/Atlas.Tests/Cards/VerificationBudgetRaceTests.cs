using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// The last place of the day asked for by two cards at once (plan B003, finding 3): the question "is there a place" and the taking of it
/// are one act under the gate, so one card gets it and the other is deferred.
/// </summary>
public sealed class VerificationBudgetRaceTests(TestDatabase database, CardCapOneFactory factory)
    : CardScenario(database, factory), IClassFixture<CardCapOneFactory>
{
    [Fact]
    public async Task Two_cards_that_ask_for_the_last_place_together_get_one_pending_and_one_deferred()
    {
        int first = await IdOfAsync("Свет");
        int second = await IdOfAsync("Гравитация");
        // The wordings of the link kinds of the two cards differ: a kind that both take is locked by the first until its commit, and
        // the second could never come to the gate of the budget.
        string suffix = Guid.NewGuid().ToString("N");
        string forFirst = CardWithKinds("первая " + suffix);
        string forSecond = CardWithKinds("вторая " + suffix);
        Hooks.Answer = request => request.Purpose == "card" ? (request.ReplayKey == "Свет" ? forFirst : forSecond) : null;
        var barrier = new PairBarrier();
        Hooks.BeforeReserve = barrier.ArriveAsync;

        Task<HttpResponseMessage> a = WriteCardAsync(first);
        Task<HttpResponseMessage> b = WriteCardAsync(second);
        WrittenKnowledgeView one = await ReadAsync<WrittenKnowledgeView>(await a);
        WrittenKnowledgeView other = await ReadAsync<WrittenKnowledgeView>(await b);

        Assert.True(barrier.BothArrived, "the two cards were not held together");
        CardCheck[] checks = [.. new[] { one.Card!.Check, other.Card!.Check }.Order()];
        Assert.Equal([CardCheck.Pending, CardCheck.Deferred], checks);
    }

    [Fact]
    public async Task A_card_and_a_request_that_ask_for_the_last_place_together_share_it_once()
    {
        int probe = await IdOfAsync("Время");
        int star = await IdOfAsync("Свет");
        await WriteCardOfTheProbeAsync(probe);
        // The board of this class keeps the places of the cards the other test wrote: the race runs on a service of its own.
        using var own = new CardCapOneFactory();
        own.Hooks.Reset();
        own.Hooks.Answer = request => request.Purpose == "card" ? GoodCard() : null;
        var barrier = new PairBarrier();
        own.Hooks.BeforeReserve = barrier.ArriveAsync;
        own.Hooks.BeforeRequest = barrier.ArriveAsync;
        using HttpClient client = own.CreateClient();

        Task<HttpResponseMessage> write = client.PostAsync($"/api/knowledge/{star}/card", null, Ct);
        Task<HttpResponseMessage> request = client.PostAsync($"/api/knowledge/{probe}/card/verification", null, Ct);
        WrittenKnowledgeView card = await ReadAsync<WrittenKnowledgeView>(await write);
        HttpResponseMessage asked = await request;

        Assert.True(barrier.BothArrived, "the card and the request were not held together");
        bool cardHasIt = card.Card!.Check == CardCheck.Pending;
        bool requestHasIt = asked.StatusCode == HttpStatusCode.Accepted;
        Assert.NotEqual(cardHasIt, requestHasIt);
        if (requestHasIt)
        {
            Assert.Equal(CardCheck.Pending, StateOn(own, probe));
            Assert.Equal(CardCheck.Deferred, card.Card.Check);
            return;
        }

        Assert.Null(StateOn(own, probe));
        Assert.Equal(HttpStatusCode.Conflict, asked.StatusCode);
        Assert.Equal("verification-cap", await ProblemTypeAsync(asked));
    }

    // What the board of the service holds for the knowledge: its only state, or none.
    private static CardCheck? StateOn(CardCapOneFactory service, int knowledgeId)
    {
        CardMarksSnapshot marks = service.Services.GetRequiredService<CardBoard>().Read(knowledgeId);
        return marks.Checks.Count == 0 ? null : marks.Checks.Values.Single();
    }

    private static string CardWithKinds(string kind)
    {
        return CardAnswer(
            "Об этом знании говорят [[Фотон|фотоны]].",
            ("Фотон", "structure", kind + " один", "Один."),
            ("Оптика", "application", kind + " два", "Два."),
            ("Масса", "explanation", kind + " три", "Три."),
            ("Время", "structure", kind + " четыре", "Четыре."));
    }
}
