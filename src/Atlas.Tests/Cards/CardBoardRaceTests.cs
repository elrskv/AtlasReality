using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Cards;

/// <summary>
/// The races of the board that the seventh blind check of GPT found, by name: a place counted twice or lost around a "more" that is
/// not committed yet, and an accepted manual retry that never ran. With the board as one state machine per knowledge they are not
/// states it can reach; the tests keep the sequences.
/// </summary>
public sealed class CardBoardRaceTests
{
    private static CardBoard NewBoard() => new(TimeProvider.System);

    private static CardCheck? StateOf(CardBoard board, int knowledgeId, int version) =>
        board.Read(knowledgeId).Checks.TryGetValue(version, out CardCheck state) ? state : null;

    private static Task<VerificationTicket?> TakeNow(CardBoard board) => board.TakeAsync(TimeSpan.Zero, CancellationToken.None);

    // GPT, seventh check, finding 1: cap 1, 101 queued, "more" reserves 102, a request for 101 comes before 102 commits.
    private static CardBoard WithARequestForTheOldVersionWhileMoreIsNotCommitted()
    {
        CardBoard board = NewBoard();
        Assert.True(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        Assert.True(board.Reserve(1, 102, 0, 1));

        Assert.Equal(RequestOutcome.AlreadyQueued, board.Request(1, 101, 0, 1));

        Assert.Equal(1, board.Places);
        return board;
    }

    [Fact]
    public async Task A_request_for_the_old_version_while_more_is_reserved_then_the_commit_of_more_leaves_one_place_and_one_ticket()
    {
        CardBoard board = WithARequestForTheOldVersionWhileMoreIsNotCommitted();
        // The old version is not taken while the write that will replace it is under way: its check would be for nothing.
        Assert.Null(await TakeNow(board));

        board.Confirm(1, 102);

        Assert.Equal(1, board.Places);
        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, 0, 1));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_request_for_the_old_version_while_more_is_reserved_then_the_rollback_of_more_leaves_one_place_and_one_ticket()
    {
        CardBoard board = WithARequestForTheOldVersionWhileMoreIsNotCommitted();

        board.Withdraw(1, 102);

        Assert.Equal(1, board.Places);
        Assert.Null(StateOf(board, 1, 102));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        // The capacity is not given a second time: the accepted check of 101 can still make its attempt today.
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, 0, 1));
        VerificationTicket? ticket = await TakeNow(board);
        Assert.Equal(new VerificationTicket(1, 101), ticket);
        Assert.Null(await TakeNow(board));
        board.Attempted(1, 101);
        Assert.Equal(0, board.Places);
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, attemptsToday: 1, cap: 1));
    }

    // GPT, seventh check, finding 2: the request queues the version before its write confirms it, the service takes it, the write
    // confirms it while it is in flight - it must not be queued a second time.
    [Fact]
    public async Task A_manual_retry_after_a_failed_check_of_a_version_confirmed_while_in_flight_runs()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        Assert.Equal(RequestOutcome.AlreadyQueued, board.Request(1, 101, 0, 5));
        VerificationTicket? ticket = await TakeNow(board);
        board.Confirm(1, 101);
        board.Attempted(1, 101);
        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(ticket!.Value);

        // No entry was left in the queue by the confirmation, so the retry is not mistaken for one that waits already.
        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, attemptsToday: 1, cap: 5));

        Assert.True(board.Waits(1, 101));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_confirmation_of_a_version_in_flight_does_not_queue_it_again()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Request(1, 101, 0, 5);
        VerificationTicket? ticket = await TakeNow(board);

        board.Confirm(1, 101);

        Assert.Equal(1, board.Places);
        board.Attempted(1, 101);
        board.Verified(1, 101, 150);
        board.Complete(ticket!.Value);
        Assert.Null(await TakeNow(board));
        Assert.Equal(0, board.Places);
        Assert.False(board.Knows(1));
    }

    [Fact]
    public async Task A_retry_accepted_before_the_ticket_of_the_failed_check_is_back_runs_once_it_is()
    {
        CardBoard board = NewBoard();
        board.Request(1, 101, 0, 5);
        VerificationTicket? ticket = await TakeNow(board);
        board.Attempted(1, 101);
        board.Settle(1, 101, CardCheck.Failed);

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, attemptsToday: 1, cap: 5));

        // One ticket of a knowledge is out at a time, so the service's "complete" is never taken for the retry's.
        Assert.Null(await TakeNow(board));
        board.Complete(ticket!.Value);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }

    [Fact]
    public async Task A_place_reserved_by_a_write_that_rolls_back_goes_to_the_committed_version_that_waits_for_room()
    {
        CardBoard board = NewBoard();
        board.Reserve(9, 901, 0, 1);
        board.Confirm(9, 901);
        Assert.False(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        VerificationTicket? other = await TakeNow(board);
        board.Attempted(9, 901);
        board.Verified(9, 901, 950);
        board.Complete(other!.Value);
        // A new day: "more" finds room and reserves it for 102, then rolls back.
        Assert.True(board.Reserve(1, 102, 0, 1));

        board.Withdraw(1, 102);

        Assert.Equal(1, board.Places);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }

    [Fact]
    public void A_write_that_never_told_its_end_is_replaced_by_the_next_write_and_its_place_is_not_lost()
    {
        CardBoard board = NewBoard();
        Assert.True(board.Reserve(1, 101, 0, 1));

        Assert.True(board.Reserve(1, 102, 0, 1));

        Assert.Equal(1, board.Places);
        Assert.Null(StateOf(board, 1, 101));
        board.Withdraw(1, 102);
        Assert.Equal(0, board.Places);
        Assert.False(board.Knows(1));
    }
}
