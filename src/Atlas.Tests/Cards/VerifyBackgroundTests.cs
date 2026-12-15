using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The second pass as the service does it, in the background (spec B003, UC-3; criterion 7): a card is written, the background service
/// takes it from the queue and checks it, and the author reads the result by the same address as before.
/// </summary>
public sealed class VerifyBackgroundTests(TestDatabase database, CardWorkerFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerFactory>
{
    [Fact]
    public async Task A_written_card_is_checked_by_the_service_and_the_result_is_read_from_the_card()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), ids => VerifyAnswerJson(
            [("которое видит глаз", "которое воспринимает глаз")],
            [
                new { id = ids[0], action = "fix", claim = "Свет — это вид электромагнитных волн.", status = "theory" },
                new { id = ids[1], action = "drop" },
            ],
            "Исправлено: глаз воспринимает свет.",
            "Связь с фотоном снята."));

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        Assert.Contains(written.Card!.Check, new[] { CardCheck.Pending, CardCheck.Done });
        CardView card = after.Card!;
        Assert.Equal(Verification.AiVerified, card.Verification);
        Assert.Equal("Свет — это излучение, которое воспринимает глаз; его частицы — фотоны. Изучает свет Оптика.", card.Description);
        Assert.Equal(["Исправлено: глаз воспринимает свет.", "Связь с фотоном снята."], card.Corrections);
        Assert.Equal(["Электромагнитное излучение", "Скорость света", "Оптика"], card.Links.Select(l => l.Name));
        Assert.Equal(card.Links, after.Ways);
        string[] words = [.. card.Mentions.Select(m => card.Description.Substring(m.Start, m.Length))];
        Assert.Equal(["излучение", "фотоны", "Оптика"], words);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {light}"));
    }

    [Fact]
    public async Task A_service_started_again_on_the_same_copy_shows_the_same_corrections_and_checks_nothing()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), ids => VerifyAnswerJson(
            [("которое видит глаз", "которое воспринимает глаз")], [new { id = ids[1], action = "drop" }], "Исправлено."));
        await WriteCardAsync(light);
        KnowledgeView first = await UntilCheckAsync(light, CardCheck.Done);

        using var restarted = new CardWorkerFactory();
        restarted.Hooks.Reset();
        using HttpClient client = restarted.CreateClient();
        KnowledgeView again = await ReadAsync<KnowledgeView>(await client.GetAsync($"/api/knowledge/{light}", Ct));

        Assert.Equal(["Исправлено."], first.Card!.Corrections);
        Assert.Equal(first.Card.Corrections, again.Card!.Corrections);
        Assert.Equal(CardCheck.Done, again.Card.Check);
        Assert.Equal(0, restarted.Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task An_empty_answer_confirms_the_card_as_it_stands()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        KnowledgeView before = await ReadAsync<KnowledgeView>(await Written(light));

        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        Assert.Equal(Verification.AiVerified, after.Card!.Verification);
        Assert.Equal(before.Card!.Description, after.Card.Description);
        Assert.Equal(before.Card.Links.Select(l => l.Name), after.Card.Links.Select(l => l.Name));
        Assert.Empty(after.Card.Corrections);
    }

    [Fact]
    public async Task A_check_that_withdraws_every_link_leaves_the_star_without_ways()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndVerify(
            GoodCard(),
            ids => VerifyAnswerJson([], [.. ids.Select(id => (object)new { id, action = "drop" })], "Все связи сняты."));
        await WriteCardAsync(light);

        KnowledgeView after = await UntilCheckAsync(light, CardCheck.Done);

        Assert.NotNull(after.Card);
        Assert.Empty(after.Card.Links);
        Assert.Empty(after.Ways);
        Assert.Equal(4, await CountAsync("link", $"from_id = {light} AND retired_at IS NOT NULL"));
    }

    // The card is written; what GET gives at once is read from the answer of the address.
    private async Task<HttpResponseMessage> Written(int id)
    {
        Assert.True((await WriteCardAsync(id)).IsSuccessStatusCode);
        return await GetAsync(id);
    }
}
