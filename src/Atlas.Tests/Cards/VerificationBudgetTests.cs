using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Cards;

/// <summary>The daily cap of the checks: the count of the attempts of the local day, the places, the start-up check (plan B003).</summary>
public sealed class VerificationBudgetTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    // 01:30 of 12 December at +03:00: the local day began at 21:00 UTC of the 11th, though the UTC date has not changed.
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 22, 30, 0, TimeSpan.Zero);

    // The one clock of the budget and of the board (as in the service): the day that is scanned is the day of the board.
    private static readonly ZonedClock Clock = new(
        new ManualTimeProvider(Now), TimeZoneInfo.CreateCustomTimeZone("plus3", TimeSpan.FromHours(3), "plus3", "plus3"));

    [Fact]
    public async Task Only_the_checks_of_the_service_in_the_local_day_count_against_the_cap()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        await AddAttemptAsync(PromptVersions.Verify + "1", GenerationPurpose.Verify, At(21, 30));
        // None of these counts: the day before by local time (the UTC date is the same), the next day, the probe, a card, no version.
        await AddAttemptAsync(PromptVersions.Verify + "1", GenerationPurpose.Verify, At(20, 0));
        await AddAttemptAsync(PromptVersions.Verify + "1", GenerationPurpose.Verify, Now.AddHours(23).AddMinutes(30));
        await AddAttemptAsync("проба 007 verify", GenerationPurpose.Verify, At(22, 0));
        await AddAttemptAsync(PromptVersions.Service + "card-1", GenerationPurpose.Card, At(22, 0));
        await AddAttemptAsync(null, GenerationPurpose.Verify, At(22, 0));
        VerificationBudget budget = Budget(db, board, cap: 2);

        // One attempt counts, so with the cap 2 there is room for one place and not for two.
        Assert.Equal(CardCheck.Pending, await budget.ReserveAsync(1, 101, Ct));
        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(2, 102, Ct));
    }

    [Fact]
    public async Task The_row_of_an_attempt_counts_once_its_place_has_gone()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 1);
        Assert.Equal(CardCheck.Pending, await budget.ReserveAsync(1, 101, Ct));
        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(2, 102, Ct));

        await budget.AttemptAsync(Attempt(PromptVersions.Verify + "1", GenerationPurpose.Verify, Now), 1, 101, Ct);

        // The place is gone and the row counts instead: the cap of 1 is still full.
        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(3, 103, Ct));
        string saved = $"SELECT count(*) FROM atlas.generation WHERE started_at = '{Now:O}' AND purpose = 'verify'";
        Assert.Equal(1L, await ScalarAsync<long>(saved));
    }

    // GPT, ninth check, finding 1: the save of the row of an attempt breaks, and the row may be there all the same. The board is told,
    // and the place of the failed check does not go to the next card by a count the board can no longer be sure of.
    [Fact]
    public async Task An_attempt_whose_save_breaks_leaves_its_place_to_nobody_until_the_day_is_counted_again()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 1);
        Assert.Equal(0, await budget.RefillAsync([], null, Ct));
        Assert.Equal(CardCheck.Pending, await budget.ReserveAsync(1, 101, Ct));
        board.Confirm(1, 101);
        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(2, 102, Ct));
        board.Confirm(2, 102);
        VerificationTicket? taken = await board.TakeAsync(TimeSpan.Zero, Ct);
        Generation broken = Attempt(PromptVersions.Verify + "1", GenerationPurpose.Verify, Now);
        broken.KnowledgeId = -1;

        await Assert.ThrowsAsync<DbUpdateException>(() => budget.AttemptAsync(broken, 1, 101, Ct));
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(taken!.Value);

        Assert.Equal(CardCheck.Deferred, board.Read(2).Checks[102]);
        Assert.Null(await board.TakeAsync(TimeSpan.Zero, Ct));
    }

    // TD-46 (GPT, tenth check, finding 2): the save of the first attempt breaks and writes no row. The next attempt counts the day
    // under the gate, and that count reaches the board: the deferred card gets the room that is left without a request of anybody.
    [Fact]
    public async Task The_count_of_the_next_attempt_gives_the_room_out_again_after_an_attempt_whose_save_broke()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 2);
        Assert.Equal(0, await budget.RefillAsync([], null, Ct));
        Assert.Equal(CardCheck.Pending, await budget.ReserveAsync(1, 101, Ct));
        board.Confirm(1, 101);
        Assert.Equal(CardCheck.Pending, await budget.ReserveAsync(2, 102, Ct));
        board.Confirm(2, 102);
        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(3, 103, Ct));
        board.Confirm(3, 103);
        VerificationTicket? first = await board.TakeAsync(TimeSpan.Zero, Ct);
        Generation broken = Attempt(PromptVersions.Verify + "1", GenerationPurpose.Verify, Now);
        broken.KnowledgeId = -1;
        await Assert.ThrowsAsync<DbUpdateException>(() => budget.AttemptAsync(broken, 1, 101, Ct));
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(first!.Value);
        Assert.Equal(CardCheck.Deferred, board.Read(3).Checks[103]);
        VerificationTicket? second = await board.TakeAsync(TimeSpan.Zero, Ct);
        await using AtlasDbContext fresh = Db();

        Assert.True(await Budget(fresh, board, cap: 2).AttemptAsync(
            Attempt(PromptVersions.Verify + "1", GenerationPurpose.Verify, Now), 2, 102, Ct));

        Assert.Equal(new VerificationTicket(2, 102), second);
        Assert.Equal(CardCheck.Pending, board.Read(3).Checks[103]);
    }

    [Fact]
    public async Task A_cap_of_zero_gives_no_place_and_a_request_then_has_no_room()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 0);

        Assert.Equal(CardCheck.Deferred, await budget.ReserveAsync(1, 101, Ct));
        Assert.Equal(RequestOutcome.NoRoom, await budget.RequestAsync(1, 101, budget.Mark, Ct));
    }

    [Fact]
    public async Task A_request_takes_a_place_and_a_second_one_is_already_queued()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 1);

        Assert.Equal(RequestOutcome.Queued, await budget.RequestAsync(1, 101, budget.Mark, Ct));
        Assert.Equal(RequestOutcome.AlreadyQueued, await budget.RequestAsync(1, 101, budget.Mark, Ct));
        Assert.Equal(RequestOutcome.NoRoom, await budget.RequestAsync(2, 102, budget.Mark, Ct));
    }

    [Fact]
    public async Task A_rescan_queues_as_many_cards_as_there_is_room_for_the_newest_first()
    {
        using CardBoard board = new(Clock);
        await using AtlasDbContext db = Db();
        VerificationBudget budget = Budget(db, board, cap: 2);

        int queued = await budget.RefillAsync([new QueuedCard(1, 101), new QueuedCard(2, 102), new QueuedCard(3, 103)], null, Ct);

        // The newest versions get the room, whatever the order of the list.
        Assert.Equal(2, queued);
        Assert.Equal(CardCheck.Deferred, board.Read(1).Checks[101]);
        Assert.Equal(CardCheck.Pending, board.Read(2).Checks[102]);
        Assert.Equal(CardCheck.Pending, board.Read(3).Checks[103]);
    }

    [Fact]
    public void The_service_starts_with_the_cap_of_twenty_unless_it_is_set()
    {
        Assert.Equal(20, Factory.Services.GetRequiredService<IOptions<VerificationOptions>>().Value.DailyCap);
        using var off = new CardFactory(0);
        Assert.Equal(0, off.Services.GetRequiredService<IOptions<VerificationOptions>>().Value.DailyCap);
    }

    [Fact]
    public void A_negative_cap_stops_the_service_at_start()
    {
        using var wrong = new CardFactory(-1);

        Exception error = Assert.ThrowsAny<Exception>(() => wrong.CreateClient());

        Assert.Contains("Atlas:Verification:DailyCap", error.ToString(), StringComparison.Ordinal);
    }

    private static DateTimeOffset At(int hour, int minute) => new(2026, 12, 11, hour, minute, 0, TimeSpan.Zero);

    private static VerificationBudget Budget(AtlasDbContext db, CardBoard board, int cap) =>
        new(db, board, Options.Create(new VerificationOptions { DailyCap = cap }), Clock);

    private static Generation Attempt(string? version, GenerationPurpose purpose, DateTimeOffset at) =>
        new() { Purpose = purpose, Model = "test", PromptVersion = version, StartedAt = at };

    private static async Task AddAttemptAsync(string? version, GenerationPurpose purpose, DateTimeOffset startedAt)
    {
        await using AtlasDbContext db = Db();
        db.Generations.Add(Attempt(version, purpose, startedAt));
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private static AtlasDbContext Db()
    {
        DbContextOptionsBuilder<AtlasDbContext> options = new();
        options.UseAtlas(TestSettings.Db(TestSettings.Build()).ConnectionString(TestSettings.ServiceContentRoot));
        return new AtlasDbContext(options.Options);
    }

    // The clock of the service with a zone of its own: the local day is read from it.
    private sealed class ZonedClock(TimeProvider inner, TimeZoneInfo zone) : TimeProvider
    {
        public override TimeZoneInfo LocalTimeZone => zone;

        public override DateTimeOffset GetUtcNow() => inner.GetUtcNow();
    }
}
