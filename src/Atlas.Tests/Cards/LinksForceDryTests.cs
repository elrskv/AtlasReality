using Atlas.Application.Features.Cards;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>An instance that cannot write still proposes links for the eye, and stores nothing (spec B004, criterion 8).</summary>
public sealed class LinksForceDryTests(TestDatabase database, CardForceDryFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardForceDryFactory>
{
    [Fact]
    public async Task An_instance_that_cannot_write_answers_the_ways_with_dry_and_stores_nothing()
    {
        int star = await StarAsync();
        int trace = await TraceAsync(star);
        string name = "Новое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(GoodLinks(name));
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await ProposeAsync(star));

        Assert.True(written.Dry);
        Assert.Equal(4, written.Ways.Count);
        WrittenWay made = Assert.Single(written.Ways, w => w.Name == name);
        Assert.Null(made.To);
        Assert.False(made.Confirmed);
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Equal(1, await CountAsync("link", $"id = {trace} AND retired_at IS NULL"));
        Assert.Empty((await ReadKnowledgeAsync(star)).Ways);
    }
}
