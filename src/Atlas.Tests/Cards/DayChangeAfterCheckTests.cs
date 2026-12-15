using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The change of the local day that comes while a check is running (GPT, third diff check): when the check ends the queue is empty and
/// the wait for the next card would not end at that midnight, so the day is looked at before the wait as well.
/// </summary>
public sealed class DayChangeAfterCheckTests(TestDatabase database, CardWorkerCapOneFactory factory)
    : CardScenario(database, factory), IClassFixture<CardWorkerCapOneFactory>
{
    [Fact]
    public async Task A_check_that_ends_after_midnight_with_an_empty_queue_queues_the_deferred_cards_at_once()
    {
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        var held = new Gate();
        int calls = 0;
        Hooks.AiBefore = (request, ct) =>
            request.Purpose == "verify" && Interlocked.Increment(ref calls) == 1 ? held.PassAsync(ct) : Task.CompletedTask;
        int first = await WriteAsync("Луна");
        await held.ReachedAsync();
        int second = await WriteAsync("Вода");
        Assert.Equal(CardCheck.Deferred, (await ReadAsync<KnowledgeView>(await GetAsync(second))).Card!.Check);

        factory.Clock.Advance(TimeSpan.FromHours(24));
        held.Open();

        await UntilCheckAsync(first, CardCheck.Done);
        await UntilCheckAsync(second, CardCheck.Done);
        Assert.Equal(2, Hooks.CallsOf("verify"));
    }

    private async Task<int> WriteAsync(string star)
    {
        int id = await IdOfAsync(star);
        Assert.True((await WriteCardAsync(id)).IsSuccessStatusCode);
        return id;
    }
}
