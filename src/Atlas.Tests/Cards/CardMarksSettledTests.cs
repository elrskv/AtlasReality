using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Cards;

/// <summary>
/// <c>CardMarksSnapshot.Settled</c> (T08, finding 5 of plan B004): the marks the reader reports when the third attempt still sees the
/// marks move. A write on now shows as it is; else the write of before; never both marks.
/// </summary>
public sealed class CardMarksSettledTests
{
    private static CardMarksSnapshot Marks(long version, bool writing = false, bool proposing = false) =>
        new(version, writing, proposing, new Dictionary<int, CardCheck>(), true);

    [Fact]
    public void Quiet_has_no_proposal() => Assert.False(CardMarksSnapshot.Quiet.Proposing);

    [Fact]
    public void Proposing_before_and_writing_after_gives_only_writing()
    {
        CardMarksSnapshot settled = Marks(2, writing: true).Settled(Marks(1, proposing: true));

        Assert.True(settled.Writing);
        Assert.False(settled.Proposing);
    }

    [Fact]
    public void Writing_before_and_proposing_after_gives_only_proposing()
    {
        CardMarksSnapshot settled = Marks(2, proposing: true).Settled(Marks(1, writing: true));

        Assert.True(settled.Proposing);
        Assert.False(settled.Writing);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(false, false)]
    public void A_busy_before_and_a_free_after_keeps_the_previous_mark(bool writing, bool proposing)
    {
        CardMarksSnapshot settled = Marks(2).Settled(Marks(1, writing, proposing));

        Assert.Equal(writing, settled.Writing);
        Assert.Equal(proposing, settled.Proposing);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public void A_free_before_and_a_busy_after_gives_the_mark_of_the_holder(bool writing, bool proposing)
    {
        CardMarksSnapshot after = Marks(2, writing, proposing);

        CardMarksSnapshot settled = after.Settled(Marks(1));

        Assert.Same(after, settled);
    }

    [Fact]
    public void The_version_and_the_rest_stay_those_of_the_read_after()
    {
        CardMarksSnapshot after = Marks(7);

        CardMarksSnapshot settled = after.Settled(Marks(3, writing: true));

        Assert.Equal(7, settled.Version);
        Assert.Same(after.Checks, settled.Checks);
        Assert.True(settled.Scanned);
    }
}
