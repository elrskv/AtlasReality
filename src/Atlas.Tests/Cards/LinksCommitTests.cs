using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The commit of the proposed links and what the service does when its outcome is not known (plan B004, finding 3).</summary>
public sealed class LinksCommitTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_lost_confirmation_of_a_commit_that_was_made_is_a_200_and_the_ways_are_there()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Hooks.Commit = CommitMode.LoseConfirmation;

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(4, written.Ways.Count);
        KnowledgeView read = await ReadKnowledgeAsync(star);
        Assert.Equal(written.Ways.Select(w => w.To), read.Ways.Select(w => (int?)w.To));
        Assert.False(read.LinksWriting);
    }

    [Fact]
    public async Task A_commit_that_was_not_made_is_a_500_leaves_no_rows_and_the_trace_and_a_retry_asks_the_AI_again()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        Hooks.Commit = CommitMode.FailBeforeCommit;

        HttpResponseMessage failed = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NULL"));
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);

        Hooks.Commit = CommitMode.Real;
        HttpResponseMessage retried = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.OK, retried.StatusCode);
        Assert.Equal(2, Hooks.CallsOf("links"));
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NOT NULL"));
    }

    [Fact]
    public async Task A_commit_still_running_when_its_confirmation_is_lost_keeps_the_lock_and_asks_the_AI_once()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        var looked = new Gate();
        Hooks.Commit = CommitMode.CommitLate;
        Hooks.BeforeOutcomeRead = () => looked.PassAsync();

        Task<HttpResponseMessage> proposing = ProposeAsync(star);
        await looked.ReachedAsync();
        Hooks.Commit = CommitMode.Real;
        KnowledgeView during = await ReadKnowledgeAsync(star);
        HttpResponseMessage second = await ProposeAsync(star);
        // The commit ends before the outcome is read: a read that saw it still running would wait a second on the clock of the test,
        // which nobody moves (the wait itself is CommitOutcomeTests' to check).
        Hooks.LateCommit.Open();
        await Hooks.LateCommitted!.WaitAsync(TimeSpan.FromSeconds(30), Ct);
        looked.Open();
        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await proposing.WaitAsync(TimeSpan.FromSeconds(30), Ct));

        Assert.True(during.LinksWriting);
        Assert.False(during.CardWriting);
        await Expect.AssertAsync(
            second, HttpStatusCode.Conflict, "links-in-progress", "Связи ещё ищутся", "Для этого знания ещё ищутся связи.");
        Assert.Equal(1, Hooks.CallsOf("links"));
        Assert.Equal(4, written.Ways.Count);
        KnowledgeView after = await ReadKnowledgeAsync(star);
        Assert.False(after.LinksWriting);
        Assert.Equal(4, after.Ways.Count);
    }
}
