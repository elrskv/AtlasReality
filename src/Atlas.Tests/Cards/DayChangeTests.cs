using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The change of the local day in the background service (plan B003, finding 4): the cards the cap deferred are scanned again and get
/// their room, and a card taken from the queue on the border of the day goes back and is checked on the new day, once.
/// </summary>
public sealed class DayChangeTests(TestDatabase database, CardWorkerCapTwoFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerCapTwoFactory>
{
    [Fact]
    public async Task The_cards_the_cap_deferred_are_queued_after_midnight_and_checked()
    {
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        int first = await WriteAsync("Свет");
        int second = await WriteAsync("Гравитация");
        int third = await WriteAsync("Время");
        await UntilCheckAsync(first, CardCheck.Done);
        await UntilCheckAsync(second, CardCheck.Done);
        Assert.Equal(CardCheck.Deferred, (await ReadAsync<KnowledgeView>(await GetAsync(third))).Card!.Check);
        await UntilTheWorkerWaitsAsync();

        factory.Clock.Advance(TimeSpan.FromHours(24));

        await UntilCheckAsync(third, CardCheck.Done);
        Assert.Equal(3, Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_card_taken_on_the_border_of_the_day_goes_back_and_is_checked_once_on_the_new_day()
    {
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        var held = new Gate();
        int calls = 0;
        Hooks.AiBefore = (request, ct) =>
            request.Purpose == "verify" && Interlocked.Increment(ref calls) == 1 ? held.PassAsync(ct) : Task.CompletedTask;
        int first = await WriteAsync("Луна");
        await held.ReachedAsync();
        int second = await WriteAsync("Вода");

        factory.Clock.Advance(TimeSpan.FromHours(24));
        held.Open();

        await UntilCheckAsync(first, CardCheck.Done);
        await UntilCheckAsync(second, CardCheck.Done);
        Assert.Equal(2, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {second}"));
    }

    [Fact]
    public async Task A_request_for_a_card_of_the_probe_that_was_accepted_survives_the_change_of_the_day_and_is_checked()
    {
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        // A star without a card: the probe card is written for it here, a card that was in the copy would be put out of date for good
        int probe = await IdOfAsync("Луна");
        await WriteCardOfTheProbeAsync(probe);
        var held = new Gate();
        int calls = 0;
        Hooks.AiBefore = (request, ct) =>
            request.Purpose == "verify" && Interlocked.Increment(ref calls) == 1 ? held.PassAsync(ct) : Task.CompletedTask;
        int first = await WriteAsync("Земля");
        await held.ReachedAsync();
        HttpResponseMessage asked = await Client.PostAsync($"/api/knowledge/{probe}/card/verification", null, Ct);
        Assert.Equal(System.Net.HttpStatusCode.Accepted, asked.StatusCode);

        factory.Clock.Advance(TimeSpan.FromHours(24));
        held.Open();

        await UntilCheckAsync(first, CardCheck.Done);
        KnowledgeView checkedProbe = await UntilCheckAsync(probe, CardCheck.Done);
        Assert.Equal(2, Hooks.CallsOf("verify"));
        Assert.Equal(1, await CountAsync("generation", $"purpose = 'verify' AND knowledge_id = {probe}"));
        Assert.NotNull(checkedProbe.Card);
    }

    private async Task<int> WriteAsync(string star)
    {
        int id = await IdOfAsync(star);
        Assert.True((await WriteCardAsync(id)).IsSuccessStatusCode);
        return id;
    }

    // The worker is waiting for a card with a timer on the clock of the service: a move of the clock now is not lost.
    private async Task UntilTheWorkerWaitsAsync()
    {
        for (int attempt = 0; attempt < 200 && factory.Clock.PendingTimers == 0; attempt++)
        {
            await Task.Delay(25, Ct);
        }

        Assert.True(factory.Clock.PendingTimers > 0, "the worker is not waiting");
    }
}
