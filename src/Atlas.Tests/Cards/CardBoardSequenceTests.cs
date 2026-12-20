namespace Atlas.Tests.Cards;

/// <summary>
/// The board under random interleavings of its operations (GPT, seventh diff check: the races were found one by one, so the whole
/// space of short sequences is walked instead). A fixed set of seeds, no database: three or four knowledges whose versions advance, a
/// daily cap of one to three, a clock that crosses midnight. After every step the invariants hold - the places taken and the attempts
/// of the day never pass the cap, an accepted request waits or is being checked, no version older than the newest holds a place or a
/// queue entry, nothing is queued twice or queued and in flight, no place is lost, no committed card is deferred while a place of the
/// day is free (GPT, eighth diff check) - and at the end the queue is drained: every request that was accepted has run, or its
/// version was replaced.
/// </summary>
public sealed class CardBoardSequenceTests
{
    private const int Seeds = 500;

    private const int Steps = 200;

    [Fact]
    public async Task Random_interleavings_keep_the_invariants_and_every_accepted_request_runs()
    {
        var failed = new List<string>();
        int confirmsAfterTheRescanOfTheNextDay = 0;
        int attemptsNotKnown = 0;
        int stepsBeforeTheRescan = 0;
        for (int seed = 1; seed <= Seeds; seed++)
        {
            using var run = new CardBoardRun(seed);
            if (await run.PlayAsync(Steps) is { } problem)
            {
                failed.Add($"seed {seed}, {problem}");
            }

            confirmsAfterTheRescanOfTheNextDay += run.ConfirmsAfterTheRescanOfTheNextDay;
            attemptsNotKnown += run.AttemptsNotKnown;
            stepsBeforeTheRescan += run.StepsBeforeTheRescan;
        }

        string kinds = string.Join(" / ", failed
            .Select(f => new string([.. f.Split(';')[0].Split(':', 2)[1].Where(c => !char.IsDigit(c))]))
            .GroupBy(k => k)
            .Select(g => $"{g.Count()} x {g.Key}"));
        Assert.True(failed.Count == 0, $"{failed.Count} of {Seeds} seeds failed. {kinds}. The first: {failed.FirstOrDefault()}");
        // The runs do walk "reserved on a full day, midnight, the rescan, then the commit" (GPT, eighth check, finding 2).
        Assert.True(confirmsAfterTheRescanOfTheNextDay >= 100, $"Only {confirmsAfterTheRescanOfTheNextDay} such confirmations.");
        // And an attempt whose save broke, and operations between a midnight and the rescan of the day (GPT, ninth check).
        Assert.True(attemptsNotKnown >= 100, $"Only {attemptsNotKnown} attempts whose write is not known.");
        Assert.True(stepsBeforeTheRescan >= 1000, $"Only {stepsBeforeTheRescan} steps between a midnight and the rescan.");
    }

    // TD-51 (GPT on the fix of TD-46): two saves of an attempt break in a row. The count the second attempt reads gives room out
    // rightly, and the run must look at the board then, before the save breaks and the count is in doubt again.
    [Fact]
    public async Task The_run_looks_at_the_board_between_the_count_of_an_attempt_and_its_save()
    {
        using var run = new CardBoardRun(440341);

        Assert.Null(await run.PlayAsync(Steps));
    }
}
