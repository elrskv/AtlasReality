using System.Text.RegularExpressions;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// Criterion 21 (spec B001 1.4, clarifications 27, 28, 35): the mark of a copy is compared exactly, the read answer is remembered until
/// restart, a failed read is not, and the three places that hold the text of the mark say the same. No database is read: the source
/// of the comment is a probe.
/// </summary>
public sealed partial class CopyMarkTests
{
    private const string Mark = "copy of atlas_seed made by New-Copy.ps1";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public void The_mark_is_the_comment_that_New_Copy_puts_and_nothing_else()
    {
        Assert.True(CopyMark.Is(Mark));
        // Equal by value, not by reference.
        Assert.True(CopyMark.Is(new string(Mark.ToCharArray())));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("copy of atlas_seed made by New-Copy.ps1 ")]
    [InlineData(" copy of atlas_seed made by New-Copy.ps1")]
    [InlineData("copy of atlas_seed made by New-Copy.ps1\n")]
    [InlineData("Copy of atlas_seed made by New-Copy.ps1")]
    [InlineData("COPY OF ATLAS_SEED MADE BY NEW-COPY.PS1")]
    [InlineData("copy of atlas_seed made by New-Copy.ps")]
    [InlineData("working database")]
    public void A_comment_that_is_not_exactly_the_mark_is_not_a_copy(string? comment) => Assert.False(CopyMark.Is(comment));

    [Fact]
    public void The_three_texts_of_the_mark_are_the_same()
    {
        // The script that puts the mark, the check of the service and the guard of the tests: one text in three places.
        Assert.Equal(Mark, CopyMark.Text);
        Assert.Equal(Mark, WorkingDatabaseGuard.CopyMark);

        string script = File.ReadAllText(Path.Combine(SourceRoot(), "tools", "New-Copy.ps1"));
        string[] mentions = [.. CopyMentions().Matches(script).Select(m => m.Value)];
        Assert.NotEmpty(mentions);
        // Every place of the script that names the mark names all of it, in single quotes: the check before a drop and the comment on.
        Assert.All(mentions, mention => Assert.Equal($"'{Mark}'", mention));
        Assert.Contains($"comment on database $Name is '{Mark}'", script, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_copy_is_read_once_and_remembered()
    {
        var probe = new CopyMarkProbe { Comment = Mark };
        var copy = new DatabaseCopy(probe);

        bool first = await copy.IsCopyAsync(Ct);
        bool second = await copy.IsCopyAsync(Ct);

        Assert.True(first);
        Assert.True(second);
        Assert.Equal(1, probe.Reads);
    }

    [Fact]
    public async Task A_database_that_is_not_a_copy_is_read_once_and_remembered()
    {
        var probe = new CopyMarkProbe { Comment = null };
        var copy = new DatabaseCopy(probe);

        bool first = await copy.IsCopyAsync(Ct);
        // A mark put on later is seen after a restart (clarification 28): the answer kept is still "not a copy".
        probe.Comment = Mark;
        bool second = await copy.IsCopyAsync(Ct);

        Assert.False(first);
        Assert.False(second);
        Assert.Equal(1, probe.Reads);
    }

    [Fact]
    public async Task A_failed_read_is_thrown_and_not_remembered_the_next_call_reads_again()
    {
        var probe = new CopyMarkProbe { Comment = Mark };
        probe.FailNext(1);
        var copy = new DatabaseCopy(probe);

        await Assert.ThrowsAsync<InvalidOperationException>(() => copy.IsCopyAsync(Ct));
        bool next = await copy.IsCopyAsync(Ct);
        bool remembered = await copy.IsCopyAsync(Ct);

        Assert.True(next);
        Assert.True(remembered);
        Assert.Equal(2, probe.Reads);
    }

    // Anywhere the script says "copy of atlas_seed made by", with the quote before it and what follows up to the next quote.
    [GeneratedRegex(@"'copy of atlas_seed made by[^']*'")]
    private static partial Regex CopyMentions();

    private static string SourceRoot() => Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
}
