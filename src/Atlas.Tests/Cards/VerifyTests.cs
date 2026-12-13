using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The second pass over a card (spec B003, UC-3; criterion 7): what the check changes and what it leaves.</summary>
public sealed class VerifyTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Fixes_card()
    {
        int light = await IdOfAsync(Star);
        KnowledgeView before = await WrittenAsync(light, ids => VerifyAnswerJson(
            [("которое видит глаз", "которое воспринимает глаз")],
            [
                new { id = ids[0], action = "fix", claim = "Свет — это вид электромагнитных волн.", status = "theory" },
                new { id = ids[1], action = "drop" },
            ],
            "Исправлено: глаз воспринимает свет.",
            "Связь с фотоном снята."));

        await VerifyAsync(light);

        KnowledgeView after = await ReadAsync<KnowledgeView>(await GetAsync(light));
        CardView card = after.Card!;
        Assert.Equal(Verification.AiVerified, card.Verification);
        Assert.Equal(CardCheck.Done, card.Check);
        Assert.Equal("Свет — это излучение, которое воспринимает глаз; его частицы — фотоны. Изучает свет Оптика.", card.Description);
        Assert.Equal(["Исправлено: глаз воспринимает свет.", "Связь с фотоном снята."], card.Corrections);
        Assert.Equal(["Электромагнитное излучение", "Скорость света", "Оптика"], card.Links.Select(l => l.Name));
        Assert.Equal("Свет — это вид электромагнитных волн.", card.Links[0].Claim);
        Assert.Equal(EpistemicStatus.Theory, card.Links[0].Status);
        // The words that were marked lead to the knowledge they led to
        string[] words = [.. card.Mentions.Select(m => card.Description.Substring(m.Start, m.Length))];
        Assert.Equal(["излучение", "фотоны", "Оптика"], words);
        Assert.Equal(before.Card!.Mentions.Select(m => m.To), card.Mentions.Select(m => m.To));
        Assert.Equal(1, Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task The_check_is_stored_as_an_attempt_a_new_version_and_a_withdrawn_link()
    {
        int light = await IdOfAsync(Star);
        int photon = await IdOfAsync("Фотон");
        int first = await WrittenVersionAsync(light, ids => VerifyAnswerJson(
            [("которое видит глаз", "которое воспринимает глаз")], [new { id = ids[1], action = "drop" }], "Исправлено."));

        await VerifyAsync(light);

        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {light} AND raw_output IS NOT NULL"));
        Assert.Equal(
            1,
            await CountAsync(
                "description d JOIN atlas.generation g ON g.id = d.generation_id",
                $"d.knowledge_id = {light} AND d.is_current AND g.purpose = 'verify' AND d.verification = 'ai_verified'"));
        Assert.Equal(1, await CountAsync("description", $"id = {first} AND NOT is_current AND verification = 'ai_created'"));
        Assert.Equal(1, await CountAsync("link", $"from_id = {light} AND to_id = {photon} AND retired_at IS NOT NULL"));
        // What the new text still marks has its rows on the new call
        Assert.Equal(
            3,
            await CountAsync(
                "reconciliation r JOIN atlas.description d ON d.generation_id = r.generation_id",
                $"d.knowledge_id = {light} AND d.is_current AND r.context = 'description'"));
    }

    [Fact]
    public async Task An_empty_answer_confirms_the_card_as_it_is()
    {
        int light = await IdOfAsync(Star);
        KnowledgeView before = await WrittenAsync(light, _ => VerifyAnswerJson([], []));

        await VerifyAsync(light);

        KnowledgeView after = await ReadAsync<KnowledgeView>(await GetAsync(light));
        Assert.Equal(Verification.AiVerified, after.Card!.Verification);
        Assert.Equal(before.Card!.Description, after.Card.Description);
        Assert.Equal(before.Card.Links.Select(l => l.Name), after.Card.Links.Select(l => l.Name));
        Assert.Empty(after.Card.Corrections);
    }

    // The card is written, and the AI is told how to check it; what GET gives is the card before the check.
    private async Task<KnowledgeView> WrittenAsync(int id, Func<IReadOnlyList<int>, string> verify)
    {
        AnswerCardAndVerify(GoodCard(), verify);
        Assert.True((await WriteCardAsync(id)).IsSuccessStatusCode);
        return await ReadAsync<KnowledgeView>(await GetAsync(id));
    }

    private async Task<int> WrittenVersionAsync(int id, Func<IReadOnlyList<int>, string> verify)
    {
        await WrittenAsync(id, verify);
        return await CurrentVersionAsync(id);
    }
}
