using Atlas.Application.Common.Ai;
using Atlas.Application.Features.Cards;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>The card written after the links were proposed (spec B004, UC-2, criterion 9).</summary>
public sealed class CardAfterLinksTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private const string Description = "О свете говорят [[Скорость света|скорость]] и [[Масса|массу]].";

    private AiRequest? _cardRequest;

    [Fact]
    public async Task The_request_for_the_card_names_the_proposed_targets_and_has_the_second_version()
    {
        (int star, string fresh) = await ProposedStarAsync();

        await WriteCardAsync(star);

        Assert.NotNull(_cardRequest);
        Assert.Equal("product-card-2", _cardRequest.PromptVersion);
        Assert.Contains("Proposed earlier", _cardRequest.Prompt, StringComparison.Ordinal);
        foreach (string title in new[] { FirstKnown, "Фотон", "Оптика", fresh })
        {
            Assert.Contains(Environment.NewLine + title + Environment.NewLine, _cardRequest.Prompt, StringComparison.Ordinal);
        }

        Assert.Equal(
            1, await CountAsync("generation", $"purpose = 'card' AND knowledge_id = {star} AND prompt_version = 'product-card-2'"));
    }

    [Fact]
    public async Task After_the_card_is_written_the_proposed_links_are_retired_and_their_rows_and_claims_stay()
    {
        (int star, _) = await ProposedStarAsync();
        string proposed = $"l.from_id = {star} AND g.purpose = 'links'";
        string join = "link l JOIN atlas.generation g ON g.id = l.generation_id";

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(star));

        Assert.Equal(4, await CountAsync(join, $"{proposed} AND l.retired_at IS NOT NULL"));
        Assert.Equal(4, await CountAsync(join, proposed));
        Assert.Equal(
            4, await CountAsync($"claim c JOIN atlas.{join} ON l.id = c.link_id", $"{proposed} AND c.verification = 'ai_created'"));
        Assert.Equal(4, await CountAsync("link", $"from_id = {star} AND retired_at IS NULL"));
        Assert.NotNull(written.Card);
        Assert.Equal(4, written.Ways.Count);
        Assert.Equal(written.Card.Links.Select(w => w.To), written.Ways.Select(w => w.To));
        Assert.Equal(written.Card.Links.Select(w => w.Claim), written.Ways.Select(w => w.Claim));
        Assert.Equal(written.Ways.Select(w => w.To), (await ReadKnowledgeAsync(star)).Ways.Select(w => (int?)w.To));
    }

    [Fact]
    public async Task A_star_without_proposed_links_gets_a_request_without_the_block()
    {
        int light = await IdOfAsync(Star);
        AnswerCard();

        await WriteCardAsync(light);

        Assert.NotNull(_cardRequest);
        Assert.DoesNotContain("Proposed earlier", _cardRequest.Prompt, StringComparison.Ordinal);
    }

    private async Task<(int Star, string Fresh)> ProposedStarAsync()
    {
        int star = await StarAsync();
        string fresh = "Новое" + Guid.NewGuid().ToString("N");
        AnswerLinksWith(GoodLinks(fresh));
        Assert.True((await ProposeAsync(star)).IsSuccessStatusCode);
        AnswerCard();
        return (star, fresh);
    }

    private void AnswerCard() => Hooks.Answer = CardAnswerFor;

    private string? CardAnswerFor(AiRequest request)
    {
        if (request.Purpose != "card")
        {
            return null;
        }

        _cardRequest = request;
        return CardAnswer(
            Description,
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
            ("Время", "explanation", "замедляется", "Время зависит от скорости."),
            ("Земля", "application", "освещает", "Свет освещает Землю."));
    }
}
