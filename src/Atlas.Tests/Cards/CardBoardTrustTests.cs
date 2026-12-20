using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// The board gives free room out by its own count of the attempts only while that count is sure (GPT, ninth diff check, findings 1 and
/// 2): from a count read from the database until an attempt whose write is not known, and only after the rescan of the day. In
/// between the day is full for the deferred cards; a write and a request still come with a count of their own.
/// </summary>
public sealed class CardBoardTrustTests
{
    private static CardCheck? StateOf(CardBoard board, int knowledgeId, int version) =>
        board.Read(knowledgeId).Checks.TryGetValue(version, out CardCheck state) ? state : null;

    private static Task<VerificationTicket?> TakeNow(CardBoard board) => board.TakeAsync(TimeSpan.Zero, CancellationToken.None);

    // Cap 1: 101 is taken for its check, 201 is deferred; the row of the attempt of 101 is written, the answer of the database is
    // lost, and the check fails by the exception.
    private static async Task<CardBoard> WithAnAttemptWhoseWriteIsNotKnownAsync()
    {
        var board = new CardBoard(new ManualTimeProvider());
        Assert.Equal(0, board.Refill([], 0, 1));
        Assert.True(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        Assert.False(board.Reserve(2, 201, 0, 1));
        board.Confirm(2, 201);
        VerificationTicket? taken = await TakeNow(board);

        board.Doubt(1, 101);
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(taken!.Value);

        Assert.Equal(0, board.Places);
        return board;
    }

    [Fact]
    public async Task The_place_of_an_attempt_whose_write_is_not_known_is_not_given_out_and_a_request_on_the_full_day_is_refused()
    {
        using CardBoard board = await WithAnAttemptWhoseWriteIsNotKnownAsync();

        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
        Assert.Null(await TakeNow(board));
        // The row is there: the database counts one attempt, and the request that reads it gets no 202 for a check that cannot run.
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, 1, 1));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
    }

    [Fact]
    public async Task After_an_attempt_whose_write_is_not_known_the_next_count_of_the_database_decides()
    {
        using CardBoard board = await WithAnAttemptWhoseWriteIsNotKnownAsync();

        // The row was not written after all. A write for another knowledge reads the count; the room that is left after it is given
        // out again, the newest first.
        Assert.True(board.Reserve(3, 301, 0, 2));

        Assert.Equal(CardCheck.Pending, StateOf(board, 2, 201));
        Assert.Equal(2, board.Places);
    }

    // TD-45 (GPT, tenth check, finding 1): cap 1. The check of 101 has read it as current; "more" then writes and confirms 102 (deferred:
    // the flight holds the one place); the row of the attempt of 101 is written, the answer of the database is lost. The place of the
    // flight is spent or not - nobody knows - so it is not handed to 102.
    [Fact]
    public async Task The_place_of_a_flight_whose_attempt_is_not_known_is_not_handed_to_the_version_that_replaced_it()
    {
        using var board = new CardBoard(new ManualTimeProvider());
        board.Refill([], 0, 1);
        Assert.True(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);
        Assert.False(board.Reserve(1, 102, 0, 1));
        board.Confirm(1, 102);

        board.Doubt(1, 101);
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(taken!.Value);

        Assert.Equal(0, board.Places);
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 102));
        // The database counts the attempt: the request gets no 202 for a check that cannot run today.
        Assert.Equal(RequestOutcome.NoRoom, board.Request(1, 102, 1, 1));
        // And when the row was not written after all, the next count gives the place back.
        Assert.Equal(1, board.Refill([new QueuedCard(1, 102)], 0, 1));
    }

    // TD-49 (GPT on the fix of TD-45): the same, and between the lost answer and the end of the check a request for another knowledge
    // reads a fresh count. The board is sure of the day again, yet the doubt stays with the flight: its place is still not handed over.
    [Fact]
    public async Task A_fresh_count_before_the_check_ends_does_not_hand_over_the_place_of_the_flight_in_doubt()
    {
        using var board = new CardBoard(new ManualTimeProvider());
        board.Refill([], 0, 1);
        Assert.True(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);
        Assert.False(board.Reserve(1, 102, 0, 1));
        board.Confirm(1, 102);

        board.Doubt(1, 101);
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, 1, 1));
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(taken!.Value);

        Assert.Equal(0, board.Places);
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 102));
        Assert.Equal(RequestOutcome.NoRoom, board.Request(1, 102, 1, 1));
    }

    // Finding 2: cap 2; yesterday 201 failed and 101 was deferred. A card is written after midnight, before the rescan of the day.
    [Fact]
    public async Task Room_of_a_new_day_is_not_given_out_before_its_rescan_which_serves_the_newest_first()
    {
        var clock = new ManualTimeProvider();
        using var board = new CardBoard(clock);
        board.Refill([], 0, 2);
        Assert.True(board.Reserve(2, 201, 0, 2));
        board.Confirm(2, 201);
        VerificationTicket? taken = await TakeNow(board);
        board.Attempted(2, 201);
        board.Settle(2, 201, CardCheck.Failed);
        board.Complete(taken!.Value);
        Assert.False(board.Reserve(1, 101, 2, 2));
        board.Confirm(1, 101);
        clock.Advance(TimeSpan.FromDays(1));

        Assert.True(board.Reserve(3, 301, 0, 2));

        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
        Assert.Equal(1, board.Refill([new QueuedCard(2, 201), new QueuedCard(1, 101)], 0, 2));
        Assert.Equal(CardCheck.Pending, StateOf(board, 2, 201));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
    }

    // TD-47 (GPT, tenth check, finding 3): the scan counted the attempts just before midnight and reaches the board just after it. The
    // day that was scanned is the day of the count, not the day of the clock of the board: nothing is given out by yesterday's
    // count, and the scan of the new day, which the background service sends next, serves the cards.
    [Fact]
    public void A_scan_whose_count_is_of_the_day_before_gives_no_room_and_the_scan_of_the_new_day_does()
    {
        var clock = new ManualTimeProvider();
        using var board = new CardBoard(clock);
        var counted = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        clock.Advance(TimeSpan.FromDays(1));

        Assert.Equal(0, board.Refill([new QueuedCard(1, 101)], 0, 1, counted));

        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
        Assert.Equal(1, board.Refill([new QueuedCard(1, 101)], 0, 1, counted.AddDays(1)));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
    }

    [Fact]
    public void A_place_freed_after_midnight_waits_for_the_rescan_of_the_day()
    {
        var clock = new ManualTimeProvider();
        using var board = new CardBoard(clock);
        board.Refill([], 0, 1);
        Assert.True(board.Reserve(1, 101, 0, 1));
        Assert.False(board.Reserve(2, 201, 0, 1));
        board.Confirm(2, 201);
        clock.Advance(TimeSpan.FromDays(1));

        board.Withdraw(1, 101);

        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
        Assert.Equal(1, board.Refill([new QueuedCard(2, 201)], 0, 1));
    }
}
