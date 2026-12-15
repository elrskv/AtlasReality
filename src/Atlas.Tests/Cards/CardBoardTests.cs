using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Cards;

/// <summary>The lock part of the board (T12): one write at a time, a check waits its turn, a trial write is not seen.</summary>
public sealed class CardBoardTests
{
    private const int Star = 5;

    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(10);

    private static CardBoard NewBoard() => new(TimeProvider.System);

    [Fact]
    public async Task A_second_write_is_refused_at_once()
    {
        CardBoard board = NewBoard();
        await using CardHold first = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        await Assert.ThrowsAsync<CardInProgressException>(() => board.EnterWritingAsync(Star, visible: true, CancellationToken.None));
        await Assert.ThrowsAsync<CardInProgressException>(() => board.EnterWritingAsync(Star, visible: false, CancellationToken.None));
    }

    [Fact]
    public async Task A_trial_write_excludes_a_second_one_too()
    {
        CardBoard board = NewBoard();
        await using CardHold trial = await board.EnterWritingAsync(Star, visible: false, CancellationToken.None);

        await Assert.ThrowsAsync<CardInProgressException>(() => board.EnterWritingAsync(Star, visible: true, CancellationToken.None));
    }

    [Fact]
    public async Task Another_knowledge_is_not_held()
    {
        CardBoard board = NewBoard();
        await using CardHold first = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        await using CardHold other = await board.EnterWritingAsync(Star + 1, visible: true, CancellationToken.None);

        Assert.True(board.Read(Star).Writing);
        Assert.True(board.Read(Star + 1).Writing);
    }

    [Fact]
    public async Task A_visible_write_shows_as_card_writing_and_changes_the_version_twice()
    {
        CardBoard board = NewBoard();
        long before = board.Read(Star).Version;

        CardHold hold = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);
        CardMarksSnapshot during = board.Read(Star);
        hold.Dispose();
        CardMarksSnapshot after = board.Read(Star);

        Assert.True(during.Writing);
        Assert.NotEqual(before, during.Version);
        Assert.False(after.Writing);
        Assert.NotEqual(during.Version, after.Version);
    }

    [Fact]
    public async Task A_trial_write_changes_neither_the_version_nor_card_writing()
    {
        CardBoard board = NewBoard();
        CardMarksSnapshot before = board.Read(Star);

        CardHold hold = await board.EnterWritingAsync(Star, visible: false, CancellationToken.None);
        CardMarksSnapshot during = board.Read(Star);
        hold.Dispose();

        Assert.False(during.Writing);
        Assert.Equal(before.Version, during.Version);
        Assert.Equal(before.Version, board.Read(Star).Version);
    }

    [Fact]
    public async Task The_write_of_a_check_changes_nothing_the_reader_sees()
    {
        CardBoard board = NewBoard();
        CardMarksSnapshot before = board.Read(Star);

        await using CardHold hold = await board.EnterApplyingAsync(Star, CancellationToken.None);

        CardMarksSnapshot during = board.Read(Star);
        Assert.False(during.Writing);
        Assert.Equal(before.Version, during.Version);
    }

    [Fact]
    public async Task A_write_waits_behind_the_write_of_a_check_and_then_gets_the_lock()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);

        Task<CardHold> write = board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        Assert.False(write.IsCompleted);
        Assert.False(board.Read(Star).Writing);
        applying.Dispose();
        await using CardHold hold = await write.WaitAsync(Soon, TestContext.Current.CancellationToken);
        Assert.True(board.Read(Star).Writing);
    }

    [Fact]
    public async Task A_newcomer_is_refused_once_a_waiting_write_has_taken_the_lock()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);
        Task<CardHold> waiting = board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        applying.Dispose();

        await Assert.ThrowsAsync<CardInProgressException>(() => board.EnterWritingAsync(Star, visible: true, CancellationToken.None));
        await using CardHold hold = await waiting.WaitAsync(Soon, TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task Two_writes_behind_a_check_go_one_after_another()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);
        Task<CardHold> first = board.EnterWritingAsync(Star, visible: true, CancellationToken.None);
        Task<CardHold> second = board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        applying.Dispose();
        CardHold firstHold = await first.WaitAsync(Soon, TestContext.Current.CancellationToken);

        Assert.False(second.IsCompleted);
        firstHold.Dispose();
        await using CardHold secondHold = await second.WaitAsync(Soon, TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task The_write_of_a_check_waits_behind_a_write()
    {
        CardBoard board = NewBoard();
        CardHold write = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        Task<CardHold> applying = board.EnterApplyingAsync(Star, CancellationToken.None);

        Assert.False(applying.IsCompleted);
        write.Dispose();
        await using CardHold hold = await applying.WaitAsync(Soon, TestContext.Current.CancellationToken);
        Assert.False(board.Read(Star).Writing);
    }

    [Fact]
    public async Task A_cancelled_wait_leaves_the_line_and_the_lock_is_free_after_the_holder_goes()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);
        using var cancel = new CancellationTokenSource();
        Task<CardHold> waiting = board.EnterWritingAsync(Star, visible: true, cancel.Token);

        await cancel.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => waiting);
        applying.Dispose();

        await using CardHold fresh = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);
        Assert.True(board.Read(Star).Writing);
    }

    [Fact]
    public async Task Letting_go_twice_lets_the_next_one_in_only_once()
    {
        CardBoard board = NewBoard();
        CardHold first = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);
        first.Dispose();
        CardHold second = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        first.Dispose();

        Assert.True(board.Read(Star).Writing);
        second.Dispose();
        Assert.False(board.Read(Star).Writing);
    }
}
