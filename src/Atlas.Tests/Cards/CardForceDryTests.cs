using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Cards;

/// <summary>
/// An instance that cannot write (<c>Atlas:ForceDry</c>, the one the testers use) still writes a card for the eye: the recorded answer,
/// the words, the ways, and not one row (spec B003, criterion 2).
/// </summary>
public sealed class CardForceDryTests(TestDatabase database, ForceDryFactory factory)
    : ScenarioTest(database, factory), IClassFixture<ForceDryFactory>
{
    [Fact]
    public async Task An_instance_that_cannot_write_answers_a_card_with_dry_and_stores_nothing()
    {
        int light = await IdOfAsync("Свет");
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await Client.PostAsync($"/api/knowledge/{light}/card", null, Ct);
        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(response);

        Assert.True(written.Dry);
        WrittenCardView card = Assert.IsType<WrittenCardView>(written.Card);
        Assert.DoesNotContain("[[", card.Description, StringComparison.Ordinal);
        Assert.DoesNotContain('\n', card.Description);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(CardCheck.None, card.Check);
        Assert.InRange(card.Links.Count, 1, 6);
        Assert.Equal(card.Links, written.Ways);
        Assert.All(written.Ways, way =>
        {
            Assert.False(string.IsNullOrWhiteSpace(way.Family));
            Assert.False(string.IsNullOrWhiteSpace(way.Label));
            Assert.False(string.IsNullOrWhiteSpace(way.Claim));
            Assert.NotNull(way.Status);
        });
        Assert.Equal(before, await AtlasRowsAsync());
        Assert.Null((await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{light}", Ct))).Card);
    }
}
