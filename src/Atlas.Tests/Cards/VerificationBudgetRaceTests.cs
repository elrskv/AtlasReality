using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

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
