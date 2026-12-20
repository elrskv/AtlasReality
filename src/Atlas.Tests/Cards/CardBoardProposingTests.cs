using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Cards;

/// <summary>The lock mode of proposed links (T07, plan B004, "The lock"): who is refused at once, who waits, what the reader sees.</summary>
public sealed class CardBoardProposingTests
{
    private const int Star = 5;

    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(10);

    private static CardBoard NewBoard() => new(TimeProvider.System);

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_writing_holder_refuses_a_proposal_at_once_with_the_card_code(bool visible)
    {
        CardBoard board = NewBoard();
        await using CardHold writing = await board.EnterWritingAsync(Star, visible, CancellationToken.None);

        await Assert.ThrowsAsync<CardInProgressException>(() => board.EnterProposingAsync(Star, CancellationToken.None));
    }

    [Fact]
    public async Task A_proposing_holder_refuses_a_write_a_trial_write_and_a_proposal_at_once_with_the_links_code()
    {
        CardBoard board = NewBoard();
        await using CardHold proposing = await board.EnterProposingAsync(Star, CancellationToken.None);

        await Assert.ThrowsAsync<LinksInProgressException>(() => board.EnterWritingAsync(Star, visible: true, CancellationToken.None));
        await Assert.ThrowsAsync<LinksInProgressException>(() => board.EnterWritingAsync(Star, visible: false, CancellationToken.None));
        await Assert.ThrowsAsync<LinksInProgressException>(() => board.EnterProposingAsync(Star, CancellationToken.None));
    }

    [Fact]
    public async Task A_check_waits_behind_a_proposal_and_then_gets_the_lock()
    {
        CardBoard board = NewBoard();
        CardHold proposing = await board.EnterProposingAsync(Star, CancellationToken.None);

        Task<CardHold> applying = board.EnterApplyingAsync(Star, CancellationToken.None);

        Assert.False(applying.IsCompleted);
        Assert.True(board.Read(Star).Proposing);
        proposing.Dispose();
        await using CardHold hold = await applying.WaitAsync(Soon, TestContext.Current.CancellationToken);
        Assert.False(board.Read(Star).Proposing);
    }

    [Fact]
    public async Task A_proposal_waits_while_a_check_holds_the_knowledge_and_gets_it_after()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);

        Task<CardHold> proposing = board.EnterProposingAsync(Star, CancellationToken.None);

        Assert.False(proposing.IsCompleted);
        Assert.False(board.Read(Star).Proposing);
        applying.Dispose();
        await using CardHold hold = await proposing.WaitAsync(Soon, TestContext.Current.CancellationToken);
        Assert.True(board.Read(Star).Proposing);
    }

    [Fact]
    public async Task Everybody_waits_behind_a_check()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);

        Task<CardHold> proposing = board.EnterProposingAsync(Star, CancellationToken.None);
        Task<CardHold> writing = board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        Assert.False(proposing.IsCompleted);
        Assert.False(writing.IsCompleted);
        applying.Dispose();
        CardHold first = await proposing.WaitAsync(Soon, TestContext.Current.CancellationToken);
        Assert.False(writing.IsCompleted);
        Assert.True(board.Read(Star).Proposing);
        first.Dispose();
        await using CardHold second = await writing.WaitAsync(Soon, TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task A_newcomer_is_refused_with_the_links_code_once_a_waiting_proposal_has_taken_the_lock()
    {
        CardBoard board = NewBoard();
        CardHold applying = await board.EnterApplyingAsync(Star, CancellationToken.None);
        Task<CardHold> waiting = board.EnterProposingAsync(Star, CancellationToken.None);

        applying.Dispose();

        await Assert.ThrowsAsync<LinksInProgressException>(() => board.EnterWritingAsync(Star, visible: true, CancellationToken.None));
        await using CardHold hold = await waiting.WaitAsync(Soon, TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task A_proposal_shows_as_proposing_not_writing_and_changes_the_version_twice()
    {
        CardBoard board = NewBoard();
        long before = board.Read(Star).Version;

        CardHold hold = await board.EnterProposingAsync(Star, CancellationToken.None);
        CardMarksSnapshot during = board.Read(Star);
        hold.Dispose();
        CardMarksSnapshot after = board.Read(Star);

        Assert.True(during.Proposing);
        Assert.False(during.Writing);
        Assert.NotEqual(before, during.Version);
        Assert.False(after.Proposing);
        Assert.NotEqual(during.Version, after.Version);
    }

    [Fact]
    public async Task A_write_is_not_proposing_and_another_knowledge_is_not_held()
    {
        CardBoard board = NewBoard();
        await using CardHold writing = await board.EnterWritingAsync(Star, visible: true, CancellationToken.None);

        await using CardHold other = await board.EnterProposingAsync(Star + 1, CancellationToken.None);

        Assert.True(board.Read(Star).Writing);
        Assert.False(board.Read(Star).Proposing);
        Assert.True(board.Read(Star + 1).Proposing);
        Assert.False(board.Read(Star + 1).Writing);
    }
}
