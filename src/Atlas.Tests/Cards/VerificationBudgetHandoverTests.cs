using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The place of the day handed from memory to the database (plan B003, finding 3): while the check of one card has just made the row of
/// its attempt, a card written at that instant finds no place, and the background service asks the AI of the check exactly once.
/// </summary>
public sealed class VerificationBudgetHandoverTests(TestDatabase database, CardWorkerCapOneFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerCapOneFactory>
{
    [Fact]
    public async Task A_card_written_while_the_attempt_of_another_has_just_been_made_gets_no_place()
    {
        int first = await IdOfAsync(Star);
        int second = await IdOfAsync("Гравитация");
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        var gate = new Gate();
        Hooks.AfterAttempt = () => gate.PassAsync(Ct);

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(first));
        await gate.ReachedAsync();
        WrittenKnowledgeView competitor = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(second));
        gate.Open();
        await UntilCheckAsync(first, CardCheck.Done);

        Assert.Equal(CardCheck.Pending, written.Card!.Check);
        Assert.Equal(CardCheck.Deferred, competitor.Card!.Check);
        Assert.Equal(CardCheck.Deferred, (await ReadAsync<KnowledgeView>(await GetAsync(second))).Card!.Check);
        Assert.Equal(1, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", "purpose = 'verify' AND prompt_version LIKE 'product-%'"));
    }
}
