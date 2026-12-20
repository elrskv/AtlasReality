using System.Net;
using Atlas.Application.Features.Cards;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The limit of 190 seconds and the commit of the proposed links (plan B004, finding 4).</summary>
public sealed class LinksDeadlineTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_limit_that_runs_out_before_the_last_look_at_it_is_a_504_and_nothing_stays()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();
        // The id of the transaction is read right before COMMIT; the limit passes at that point, so COMMIT is never sent.
        Hooks.BeforeIdRead = _ => PassTheLimit();

        HttpResponseMessage response = await ProposeAsync(star);

        await Expect.AssertAsync(
            response, HttpStatusCode.GatewayTimeout, "ai-timeout", "ИИ не ответил вовремя", "Ответ не успел прийти вовремя.");
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NULL"));
        Assert.False((await ReadKnowledgeAsync(star)).LinksWriting);
    }

    [Fact]
    public async Task A_limit_that_runs_out_once_the_commit_has_begun_does_not_cut_it_and_the_answer_is_a_200()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Hooks.BeforeCommit = _ => PassTheLimit();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.Equal(4, written.Ways.Count);
        Assert.Equal(4, await LiveLinksAsync(star));
        Assert.Equal(4, (await ReadKnowledgeAsync(star)).Ways.Count);
    }

    private Task PassTheLimit()
    {
        factory.Clock.Advance(TimeSpan.FromSeconds(191));
        return Task.CompletedTask;
    }
}
