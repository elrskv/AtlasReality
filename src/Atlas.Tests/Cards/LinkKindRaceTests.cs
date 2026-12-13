using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>One wording of a link kind in two cards at once makes one kind, in whatever case (plan B003, "Правила строк").</summary>
public sealed class LinkKindRaceTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task One_wording_in_different_case_in_two_cards_at_once_is_one_kind()
    {
        int light = await IdOfAsync(Star);
        int gravity = await IdOfAsync("Гравитация");
        string wording = "родственная связь " + Guid.NewGuid().ToString("N");
        string lower = CardWithKind(wording);
        string upper = CardWithKind(wording.ToUpperInvariant());
        Hooks.Answer = request => request.Purpose == "card" ? (request.ReplayKey == Star ? lower : upper) : null;
        var barrier = new PairBarrier();
        Hooks.BeforeBegin = barrier.ArriveAsync;

        Task<HttpResponseMessage> first = WriteCardAsync(light);
        Task<HttpResponseMessage> second = WriteCardAsync(gravity);
        Assert.True((await first).IsSuccessStatusCode);
        Assert.True((await second).IsSuccessStatusCode);

        Assert.True(barrier.BothArrived, "the two cards were not held together");
        Assert.Equal(1, await CountAsync("link_kind", $"lower(label) = '{wording}'"));
        Assert.Equal(2, await CountAsync("link l JOIN atlas.link_kind k ON k.id = l.kind_id", $"lower(k.label) = '{wording}'"));
    }

    private static string CardWithKind(string kind)
    {
        return CardAnswer(
            "Об этом знании говорят [[Фотон|фотоны]].",
            ("Фотон", "kinship_dispute", kind, "Один."),
            ("Оптика", "application", "изучается в", "Два."),
            ("Масса", "explanation", "имеет предел", "Три."),
            ("Время", "structure", "состоит из", "Четыре."));
    }
}
