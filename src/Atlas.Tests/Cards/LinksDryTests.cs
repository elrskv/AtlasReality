using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>A dry run of the proposed links (spec B004, criterion 8): the same work and the same answer, nothing stays.</summary>
public sealed class LinksDryTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_dry_run_answers_the_ways_and_stores_nothing_and_the_trace_stays_live()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        string name = "Новое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(GoodLinks(name));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star, "?dry=true"));

        Assert.True(written.Dry);
        Assert.Equal(4, written.Ways.Count);
        WrittenWay made = Assert.Single(written.Ways, w => w.Name == name);
        Assert.Null(made.To);
        Assert.False(made.Confirmed);
        Assert.All(written.Ways.Where(w => w.Name != name), w => Assert.NotNull(w.To));
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NULL"));
        Assert.Equal(1, Hooks.CallsOf("links"));
    }

    [Fact]
    public async Task During_a_dry_run_the_reading_says_the_links_are_being_searched_for()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        var held = new Gate();
        Hooks.AiBefore = (AiRequest _, CancellationToken ct) => held.PassAsync(ct);

        Task<HttpResponseMessage> running = ProposeAsync(star, "?dry=true");
        await held.ReachedAsync();
        KnowledgeView during = await ReadKnowledgeAsync(star);
        held.Open();
        await ReadAsync<WrittenKnowledgeView>(await running);
        KnowledgeView after = await ReadKnowledgeAsync(star);

        Assert.True(during.LinksWriting);
        Assert.False(during.CardWriting);
        Assert.False(after.LinksWriting);
        Assert.Empty(after.Ways);
    }
}
