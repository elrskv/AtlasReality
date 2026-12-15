using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The part of the board about states, places of the cap and the queue (T13).</summary>
public sealed class CardBoardChecksTests
{
    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(10);

    private static CardBoard NewBoard() => new(TimeProvider.System);

    private static CardCheck? StateOf(CardBoard board, int knowledgeId, int version) =>
        board.Read(knowledgeId).Checks.TryGetValue(version, out CardCheck state) ? state : null;

    private static Task<VerificationTicket?> TakeNow(CardBoard board) => board.TakeAsync(TimeSpan.Zero, CancellationToken.None);

    [Fact]
    public void A_place_below_the_cap_gives_pending_and_the_cap_is_counted_with_the_places_taken()
    {
        CardBoard board = NewBoard();

        Assert.True(board.Reserve(1, 101, attemptsToday: 0, cap: 1));
        Assert.False(board.Reserve(2, 201, attemptsToday: 0, cap: 1));

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
    }

    [Fact]
    public void The_attempts_of_today_count_against_the_cap()
    {
        CardBoard board = NewBoard();

        Assert.False(board.Reserve(1, 101, attemptsToday: 3, cap: 3));
        Assert.True(board.Reserve(2, 201, attemptsToday: 2, cap: 3));
    }

    [Fact]
    public void A_withdrawn_version_loses_its_state_and_its_place()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);

        board.Withdraw(1, 101);

        Assert.Null(StateOf(board, 1, 101));
        Assert.True(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public async Task A_confirmed_pending_version_is_taken_with_its_number_and_stays_pending()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);

        VerificationTicket? ticket = await TakeNow(board);

        Assert.Equal(new VerificationTicket(1, 101), ticket);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_deferred_version_is_not_queued()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, attemptsToday: 5, cap: 5);

        board.Confirm(1, 101);

        Assert.Null(await TakeNow(board));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
    }

    [Fact]
    public async Task Nothing_is_queued_before_the_commit_is_known()
    {
        CardBoard board = NewBoard();

        board.Reserve(1, 101, 0, 5);

        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_new_version_makes_the_older_ones_forgotten_and_takes_their_place_in_the_queue()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        board.Reserve(1, 102, 0, 5);

        board.Confirm(1, 102);

        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
        Assert.True(board.Reserve(2, 201, 0, 2));
    }

    [Fact]
    public async Task A_newer_version_takes_over_the_place_and_the_queue_entry_of_an_untaken_older_one()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);

        bool room = board.Reserve(1, 102, 0, 1);
        board.Confirm(1, 102);

        Assert.True(room);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
        Assert.False(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public async Task A_withdrawn_newer_version_gives_the_place_and_the_queue_entry_back_to_the_older_one()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        board.Reserve(1, 102, 0, 1);

        board.Withdraw(1, 102);

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Null(StateOf(board, 1, 102));
        Assert.False(board.Reserve(2, 201, 0, 1));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }

    [Fact]
    public async Task The_older_version_that_is_in_flight_keeps_its_place_and_the_newer_one_is_deferred()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        await TakeNow(board);

        bool room = board.Reserve(1, 102, 0, 1);

        Assert.False(room);
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 102));
    }

    [Fact]
    public async Task The_queue_goes_by_knowledge_in_the_order_of_confirming()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Reserve(2, 201, 0, 5);
        board.Confirm(2, 201);
        board.Confirm(1, 101);

        VerificationTicket? first = await TakeNow(board);
        board.Complete(first!.Value);
        VerificationTicket? second = await TakeNow(board);

        Assert.Equal(2, first!.Value.KnowledgeId);
        Assert.Equal(1, second!.Value.KnowledgeId);
    }

    [Fact]
    public async Task A_request_is_one_step_and_a_repeat_while_queued_or_in_flight_changes_nothing()
    {
        CardBoard board = NewBoard();

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, 0, 5));
        Assert.Equal(RequestOutcome.AlreadyQueued, board.Request(1, 101, 0, 5));
        VerificationTicket? ticket = await TakeNow(board);
        Assert.Equal(RequestOutcome.AlreadyQueued, board.Request(1, 101, 0, 5));
        board.Complete(ticket!.Value);
        board.Settle(1, 101, CardCheck.Failed);

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, 0, 5));
    }

    [Fact]
    public async Task A_manual_retry_after_a_failed_check_is_queued_even_before_the_flight_is_over()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        await TakeNow(board);
        board.Settle(1, 101, CardCheck.Failed);

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, 0, 5));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
    }

    [Fact]
    public async Task A_request_for_a_newer_version_is_queued_while_the_older_one_is_checked()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 2);
        board.Confirm(1, 101);
        await TakeNow(board);
        Assert.False(board.Reserve(1, 102, 0, 1));
        board.Confirm(1, 102);

        Assert.Equal(RequestOutcome.Queued, board.Request(1, 102, 0, 3));

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
    }

    [Fact]
    public async Task A_request_for_a_newer_version_than_the_queued_one_takes_the_queue_entry_and_its_place()
    {
        CardBoard board = NewBoard();
        // 101 was queued by an earlier request; 102 is committed, the request read it before "more" told the board.
        board.Request(1, 101, 0, 1);

        RequestOutcome outcome = board.Request(1, 102, 0, 1);

        Assert.Equal(RequestOutcome.Queued, outcome);
        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_request_for_a_version_older_than_the_confirmed_one_is_stale_and_keeps_the_newer_ticket()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        board.Reserve(1, 102, 0, 5);
        board.Confirm(1, 102);

        Assert.Equal(RequestOutcome.Stale, board.Request(1, 101, 0, 5));

        VerificationTicket? ticket = await TakeNow(board);
        Assert.Equal(102, ticket!.Value.DescriptionId);
        Assert.Null(StateOf(board, 1, 101));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_stale_request_stays_stale_after_the_newer_version_was_settled_to_none()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 102, 0, 5);
        board.Confirm(1, 102);
        await TakeNow(board);
        board.Settle(1, 102, null);

        Assert.Equal(RequestOutcome.Stale, board.Request(1, 101, 0, 5));
    }

    [Fact]
    public void A_request_without_room_takes_nothing()
    {
        CardBoard board = NewBoard();

        Assert.Equal(RequestOutcome.NoRoom, board.Request(1, 101, attemptsToday: 5, cap: 5));

        Assert.Null(StateOf(board, 1, 101));
    }

    [Fact]
    public void The_row_of_the_attempt_takes_over_from_the_place()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);

        board.Attempted(1, 101);

        Assert.True(board.Reserve(2, 201, attemptsToday: 0, cap: 1));
        Assert.False(board.Reserve(3, 301, attemptsToday: 1, cap: 1));
    }

    [Fact]
    public void Settling_sets_the_state_and_frees_the_place()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);

        board.Settle(1, 101, CardCheck.Failed);

        Assert.Equal(CardCheck.Failed, StateOf(board, 1, 101));
        Assert.True(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public void Settling_with_null_forgets_the_state()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);

        board.Settle(1, 101, null);

        Assert.Null(StateOf(board, 1, 101));
    }

    [Fact]
    public void Settling_never_creates_a_state()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 102, 0, 5);
        board.Confirm(1, 102);

        board.Settle(1, 101, CardCheck.Failed);

        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
    }

    [Fact]
    public async Task An_old_attempt_in_flight_does_not_touch_the_newer_version()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        VerificationTicket? ticket = await TakeNow(board);
        board.Reserve(1, 102, 0, 5);
        board.Confirm(1, 102);

        board.Settle(1, 101, CardCheck.Failed);
        board.Complete(ticket!.Value);

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
    }

    [Fact]
    public async Task A_card_given_back_goes_to_the_head_and_keeps_its_state()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Reserve(2, 201, 0, 5);
        board.Confirm(1, 101);
        board.Confirm(2, 201);
        VerificationTicket? taken = await TakeNow(board);

        board.GiveBack(taken!.Value);

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(taken, await TakeNow(board));
    }

    [Fact]
    public void A_rescan_takes_the_room_that_is_left_newest_first_and_defers_the_rest()
    {
        CardBoard board = NewBoard();
        QueuedCard[] cards = [new(3, 301), new(2, 201), new(1, 101)];

        int queued = board.Refill(cards, attemptsToday: 1, cap: 3);

        Assert.Equal(2, queued);
        Assert.Equal(CardCheck.Pending, StateOf(board, 3, 301));
        Assert.Equal(CardCheck.Pending, StateOf(board, 2, 201));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
        Assert.True(board.Read(1).Scanned);
    }

    [Fact]
    public async Task A_rescan_leaves_the_queue_the_places_and_the_card_in_flight_alone_and_replaces_old_failures()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 9);
        board.Confirm(1, 101);
        VerificationTicket? flying = await TakeNow(board);
        board.Request(2, 201, 0, 9);
        board.Reserve(3, 301, 0, 9);
        board.Settle(3, 301, CardCheck.Failed);
        QueuedCard[] cards = [new(1, 101), new(2, 201), new(3, 301)];

        int queued = board.Refill(cards, attemptsToday: 0, cap: 9);

        Assert.Equal(1, queued);
        Assert.Equal(CardCheck.Pending, StateOf(board, 3, 301));
        Assert.Equal(new VerificationTicket(2, 201), await TakeNow(board));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
    }

    [Fact]
    public async Task A_ticket_completed_without_an_outcome_is_a_failed_check_and_its_place_is_free()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        VerificationTicket? flying = await TakeNow(board);

        // The service stops, or the check could not start: no outcome was recorded for the version.
        board.Complete(flying!.Value);

        Assert.Equal(CardCheck.Failed, StateOf(board, 1, 101));
        Assert.Null(await TakeNow(board));
        Assert.Equal(RequestOutcome.Queued, board.Request(1, 101, 0, 1));
    }

    [Fact]
    public async Task A_rescan_that_read_a_version_replaced_meanwhile_gives_the_place_to_the_newest_version()
    {
        CardBoard board = NewBoard();
        // The day was full when "more" wrote version 102 (deferred); the rescan of the new day had read 101 before that.
        // (Full by its attempts: a place that is freed would go to the deferred version at once, I6.)
        Assert.False(board.Reserve(1, 102, 1, 1));
        board.Confirm(1, 102);

        int queued = board.Refill([new(1, 101)], attemptsToday: 0, cap: 1);

        Assert.Equal(1, queued);
        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_rescan_that_read_a_replaced_version_does_not_queue_a_newest_one_that_has_no_waiting_state()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 102, 0, 5);
        board.Confirm(1, 102);
        VerificationTicket? ticket = await TakeNow(board);
        board.Settle(1, 102, null);

        // While the check of 102 is still in flight the board knows 102; once its work is done the board forgets the knowledge (ADR
        // 0011, point 2), and a rescan read that old would be discarded by the check itself, at its first read.
        int queued = board.Refill([new(1, 101)], attemptsToday: 0, cap: 5);
        board.Complete(ticket!.Value);

        Assert.Equal(0, queued);
        Assert.Null(StateOf(board, 1, 101));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task A_stale_ticket_given_back_at_the_change_of_the_day_frees_its_place_for_the_newest_version()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);
        // "More" wrote 102 while 101 was in flight: the day had no room left, 102 is deferred.
        Assert.False(board.Reserve(1, 102, 0, 1));
        board.Confirm(1, 102);

        board.GiveBack(taken!.Value);
        board.Refill([new(1, 102)], attemptsToday: 0, cap: 1);

        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
        Assert.False(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public async Task A_rescan_orders_the_cards_by_the_versions_it_resolved_not_by_the_versions_it_read()
    {
        CardBoard board = NewBoard();
        // The rescan read 201 and 101, newest first; before it ran, "more" wrote 301 for knowledge 1 on a full day (deferred).
        // (Full by its attempts: a place that is freed would go to the deferred version at once, I6.)
        Assert.False(board.Reserve(1, 301, 1, 1));
        board.Confirm(1, 301);

        int queued = board.Refill([new(2, 201), new(1, 101)], attemptsToday: 0, cap: 1);

        Assert.Equal(1, queued);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 301));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 2, 201));
        Assert.Equal(new VerificationTicket(1, 301), await TakeNow(board));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task The_check_of_a_stale_version_hands_its_place_to_the_newest_version_that_waits()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);
        Assert.False(board.Reserve(1, 102, 0, 1));
        board.Confirm(1, 102);

        // The check of 101 finds 102 current and ends before its attempt: its place was never spent.
        board.Settle(1, 101, null);
        board.Complete(taken!.Value);

        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.False(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public async Task A_successful_check_makes_its_version_the_newest_so_a_request_for_the_checked_one_is_stale()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        await TakeNow(board);
        board.Attempted(1, 101);

        board.Verified(1, 101, 150);

        Assert.Empty(board.Read(1).Checks);
        Assert.Equal(RequestOutcome.Stale, board.Request(1, 101, attemptsToday: 1, cap: 1));
        Assert.Equal(0, board.Refill([new(1, 101)], attemptsToday: 0, cap: 5));
        Assert.Null(await TakeNow(board));
    }

    [Fact]
    public async Task The_board_forgets_a_knowledge_whose_work_is_done()
    {
        CardBoard board = NewBoard();
        // A check that went the whole way: written, confirmed, taken, attempted, verified, completed.
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        VerificationTicket? ticket = await TakeNow(board);
        board.Attempted(1, 101);
        board.Verified(1, 101, 150);
        Assert.True(board.Knows(1));
        board.Complete(ticket!.Value);
        // A request without room, and a stale ticket of a version that a newer one replaced, the newer one checked.
        Assert.Equal(RequestOutcome.NoRoom, board.Request(2, 201, attemptsToday: 5, cap: 5));
        board.Reserve(3, 301, 0, 5);
        board.Confirm(3, 301);
        VerificationTicket? old = await TakeNow(board);
        board.Superseded(3, 301, 302);
        board.Complete(old!.Value);

        Assert.False(board.Knows(1));
        Assert.False(board.Knows(2));
        Assert.False(board.Knows(3));
    }

    [Fact]
    public async Task A_check_that_finds_a_newer_current_version_hands_its_place_to_it_before_its_confirmation()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 1);
        board.Confirm(1, 101);
        VerificationTicket? taken = await TakeNow(board);
        // "More" wrote 102 on a full day (deferred) and committed; the check of 101 reads 102 before "more" confirms it.
        Assert.False(board.Reserve(1, 102, 0, 1));

        board.Superseded(1, 101, 102);
        board.Complete(taken!.Value);
        board.Confirm(1, 102);

        Assert.Null(StateOf(board, 1, 101));
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 102));
        Assert.Equal(new VerificationTicket(1, 102), await TakeNow(board));
        Assert.Null(await TakeNow(board));
        Assert.False(board.Reserve(2, 201, 0, 1));
    }

    [Fact]
    public async Task A_request_that_reads_an_unconfirmed_version_queues_it_and_a_later_withdraw_keeps_it()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);

        // The commit of 101 was made, its confirmation lost; a request read 101 as current.
        RequestOutcome outcome = board.Request(1, 101, 0, 5);
        board.Withdraw(1, 101);

        Assert.NotEqual(RequestOutcome.NoRoom, outcome);
        Assert.Equal(CardCheck.Pending, StateOf(board, 1, 101));
        Assert.Equal(new VerificationTicket(1, 101), await TakeNow(board));
    }

    [Fact]
    public async Task A_request_whose_read_came_before_the_board_forgot_the_knowledge_is_stale()
    {
        CardBoard board = NewBoard();
        board.Reserve(1, 101, 0, 5);
        board.Confirm(1, 101);
        long seen = board.Forgets;
        VerificationTicket? ticket = await TakeNow(board);
        board.Attempted(1, 101);
        board.Verified(1, 101, 150);
        board.Complete(ticket!.Value);

        Assert.Equal(RequestOutcome.Stale, board.Request(1, 101, 1, 5, seen));
        Assert.Equal(RequestOutcome.Queued, board.Request(1, 150, 1, 5, board.Forgets));
    }

    [Fact]
    public void The_places_taken_before_a_rescan_count_in_it()
    {
        CardBoard board = NewBoard();
        board.Reserve(9, 901, 0, 2);

        int queued = board.Refill([new(2, 201), new(1, 101)], attemptsToday: 0, cap: 2);

        Assert.Equal(1, queued);
        Assert.Equal(CardCheck.Pending, StateOf(board, 2, 201));
        Assert.Equal(CardCheck.Deferred, StateOf(board, 1, 101));
    }

    [Fact]
    public async Task A_wait_for_a_card_ends_with_null_when_the_time_is_out()
    {
        var clock = new ManualTimeProvider();
        using var board = new CardBoard(clock);

        Task<VerificationTicket?> waiting = board.TakeAsync(TimeSpan.FromSeconds(30), CancellationToken.None);
        Assert.False(waiting.IsCompleted);
        clock.Advance(TimeSpan.FromSeconds(31));

        Assert.Null(await waiting.WaitAsync(Soon, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_wait_for_a_card_ends_when_a_card_is_confirmed()
    {
        CardBoard board = NewBoard();
        Task<VerificationTicket?> waiting = board.TakeAsync(TimeSpan.FromHours(1), CancellationToken.None);
        board.Reserve(1, 101, 0, 5);

        board.Confirm(1, 101);

        Assert.Equal(new VerificationTicket(1, 101), await waiting.WaitAsync(Soon, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_cancelled_wait_for_a_card_is_a_cancellation_not_null()
    {
        CardBoard board = NewBoard();
        using var stop = new CancellationTokenSource();
        Task<VerificationTicket?> waiting = board.TakeAsync(TimeSpan.FromHours(1), stop.Token);

        await stop.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
    }
}
