using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Cards;

/// <summary>
/// Free room is never idle (invariant I6 of the board; GPT, eighth diff check, findings 1 and 2): a knowledge holds one waiting place
/// however many of its versions want one, and a place that is freed, or the room of a new day, goes to the deferred cards at once,
/// not at the next rescan.
/// </summary>
public sealed class CardBoardRoomTests
{
    private static CardBoard NewBoard() => new(TimeProvider.System);

    private static CardCheck? StateOf(CardBoard board, int knowledgeId, int version) =>
        board.Read(knowledgeId).Checks.TryGetValue(version, out CardCheck state) ? state : null;

    private static Task<VerificationTicket?> TakeNow(CardBoard board) => board.TakeAsync(TimeSpan.Zero, CancellationToken.None);

    // Finding 1: cap 2, a replacement of the first knowledge is reserved, the rescan reads its committed version and one more card.
    private static CardBoard WithARescanWhileAReplacementIsReserved()
    {
        CardBoard board = NewBoard();
        Assert.True(board.Reserve(1, 103, 0, 2));

        Assert.Equal(2, board.Refill([new QueuedCard(1, 102), new QueuedCard(2, 101)], 0, 2));

        Assert.Equal(2, board.Places);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 103));
        Assert.Equal(CardCheck.Pending, StateOf(board, 2, 101));
        return board;
    }

    [Fact]
    public async Task A_rescan_while_a_replacement_is_reserved_gives_its_knowledge_one_place_and_the_commit_checks_both_cards()
    {
        CardBoard board = WithARescanWhileAReplacementIsReserved();

        board.Confirm(1, 103);

        Assert.Equal(2, board.Places);
        Assert.Null(StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 103), await TakeNow(board));
        Assert.Equal(new VerificationTicket(2, 101), await TakeNow(board));
    }

    [Fact]
    public async Task A_rescan_while_a_replacement_is_reserved_gives_its_knowledge_one_place_and_the_rollback_checks_both_cards()
    {
        CardBoard board = WithARescanWhileAReplacementIsReserved();

        board.Withdraw(1, 103);

        Assert.Equal(2, board.Places);
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Equal(new VerificationTicket(2, 101), await TakeNow(board));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_request_for_the_committed_version_shares_the_place_of_the_reserved_replacement(bool commits)
    {
        CardBoard board = NewBoard();
        Assert.True(board.Reserve(1, 103, 0, 1));

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 102, 0, 1));

        Assert.Equal(1, board.Places);
        if (commits)
        {
            board.Confirm(1, 103);
        }
        else
        {
            board.Withdraw(1, 103);
        }

        Assert.Equal(1, board.Places);
        Assert.Equal(new VerificationTicket(1, commits ? 103 : 102), await TakeNow(board));
    }

    // Finding 2: the day is full, a card is written (deferred); midnight comes before its commit and the rescan cannot see it.
    [Fact]
    public async Task A_card_reserved_on_a_full_day_and_confirmed_after_the_rescan_of_the_next_day_is_queued_at_once()
    {
        CardBoard board = NewBoard();
        Assert.False(board.Reserve(1, 101, 1, 1));
        Assert.Equal(0, board.Refill([], 0, 1));

        board.Confirm(1, 101);

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }

    [Fact]
    public async Task A_place_that_is_freed_goes_to_the_newest_deferred_card_at_once()
    {
        CardBoard board = NewBoard();
        board.Refill([], 0, 1);
        Assert.True(board.Reserve(1, 101, 0, 1));
        Assert.False(board.Reserve(2, 201, 0, 1));
        board.Confirm(2, 201);
        Assert.False(board.Reserve(3, 301, 0, 1));
        board.Confirm(3, 301);
        Assert.Equal(CardCheck.Deferred, StateOf(board, 3, 301));

        board.Withdraw(1, 101);

        Assert.Equal(1, board.Places);
        Assert.Equal(CardCheck.Pending, StateOf(board, 3, 301));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
        Assert.Equal(new VerificationTicket(3, 301), await TakeNow(board));
    }

    // A check that found the day full says more than the board knew: the card is not queued again in the same step, which would turn
    // the background service in a circle. The next count of the day decides.
    [Fact]
    public async Task A_check_deferred_by_a_full_day_waits_for_the_next_count_of_the_day()
    {
        CardBoard board = NewBoard();
        Assert.True(board.Reserve(1, 101, 0, 1));
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);

        board.Settle(1, 101, CardCheck.Deferred);
        board.Complete(taken!.Value);

        Assert.Equal(0, board.Places);
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
        Assert.Null(await TakeNow(board));
        Assert.Equal(1, board.Refill([new QueuedCard(1, 101)], 0, 1));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }
}
