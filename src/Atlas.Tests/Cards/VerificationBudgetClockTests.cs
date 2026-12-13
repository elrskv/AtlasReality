using System.Globalization;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The row of an attempt and the day the cap is counted for come from one reading of the clock taken inside the gate of the budget
/// (GPT, third diff check): a move of the clock past midnight while the attempt waits for the gate cannot date the row in one day and
/// apply the cap of the other.
/// </summary>
public sealed class VerificationBudgetClockTests(TestDatabase database, CardCapOneFactory factory)
    : CardScenario(database, factory), IClassFixture<CardCapOneFactory>
{
    private const string StartedDay =
        "SELECT to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM atlas.generation " +
        "WHERE purpose = 'verify' AND knowledge_id = ";

    [Fact]
    public async Task An_attempt_that_waits_for_the_gate_past_midnight_is_dated_the_new_day_and_meets_the_cap_of_the_new_day()
    {
        AnswerCardAndVerify(GoodCard(), _ => VerifyAnswerJson([], []));
        int first = await IdOfAsync("Луна");
        int second = await IdOfAsync("Вода");
        Assert.True((await WriteCardAsync(first)).IsSuccessStatusCode);
        Assert.True((await WriteCardAsync(second)).IsSuccessStatusCode);
        await VerifyAsync(first);
        string firstDay = Day(factory.Clock.GetUtcNow());
        Assert.Equal(firstDay, await StartedDayAsync(first));
        // The cap of one is spent for this day; the clock passes midnight while the attempt of the other card waits for the gate.
        Hooks.BeforeAttempt = PassMidnight;

        await VerifyAsync(second);

        string newDay = Day(factory.Clock.GetUtcNow());
        Assert.NotEqual(firstDay, newDay);
        Assert.Equal(newDay, await StartedDayAsync(second));
        Assert.Equal(2, Hooks.CallsOf("verify"));
    }

    private Task PassMidnight()
    {
        factory.Clock.Advance(TimeSpan.FromHours(24));
        return Task.CompletedTask;
    }

    private static string Day(DateTimeOffset moment) => moment.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private Task<string> StartedDayAsync(int knowledgeId) => ScalarAsync<string>(StartedDay + knowledgeId);
}
