using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// "More" (spec B003, UC-5; criterion 12): one more paragraph and up to two more ways for a card, through the service with the AI of
/// the test. The service has room for checks and no background part, so a card that is written stays <c>pending</c>.
/// </summary>
public sealed class MoreTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private const string Paragraph = "Ещё свет несёт [[Энергия|энергию]], и это объясняет, почему [[Земля]] живёт под солнцем.";

    [Fact]
    public async Task Extends_card()
    {
        int light = await IdOfAsync(Star);
        AnswerCardAndMore(SixLinks(), MoreAnswerJson(
            Paragraph,
            ("Энергия", "structure", "несёт", "Свет переносит энергию."),
            ("Земля", "application", "освещает", "Свет освещает Землю."),
            ("Гравитация", "explanation", "искривляется", "Гравитация искривляет путь света.")));
        WrittenKnowledgeView first = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));
        Assert.Equal(6, first.Card!.Links.Count);
        Assert.False(first.Card.Extended);

        WrittenKnowledgeView more = await ReadAsync<WrittenKnowledgeView>(await MoreAsync(light));

        WrittenCardView card = more.Card!;
        Assert.True(card.Extended);
        Assert.Equal(CardCheck.Pending, card.Check);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(2, card.Description.Split("\n\n").Length);
        Assert.StartsWith(first.Card.Description, card.Description, StringComparison.Ordinal);
        Assert.EndsWith("Ещё свет несёт энергию, и это объясняет, почему Земля живёт под солнцем.", card.Description);
        Assert.Equal(8, card.Links.Count);
        Assert.All(first.Card.Links, old => Assert.Contains(card.Links, now => now.To == old.To));
        Assert.Equal(2, card.Links.Count(now => first.Card.Links.All(old => old.To != now.To)));
        Assert.Equal(card.Links, more.Ways);
        Assert.Equal(2, Hooks.CallsOf("card"));
        Assert.Equal(2, await CountAsync("description", $"knowledge_id = {light}"));
        Assert.Equal(1, await CountAsync("description", $"knowledge_id = {light} AND is_current"));
        Assert.Equal(1, await CountAsync("generation", $"knowledge_id = {light} AND prompt_version = 'product-card-more-1'"));
        Assert.Equal(8, await CountAsync("link", $"from_id = {light} AND retired_at IS NULL"));
    }

    private Task<HttpResponseMessage> MoreAsync(int id, string query = "") =>
        Client.PostAsync($"/api/knowledge/{id}/card/more{query}", null, Ct);

    // Six ways to articles the test copy has.
    private static string SixLinks()
    {
        return CardAnswer(
            GoodDescription,
            ("Электромагнитное излучение", "structure", "является видом", "Свет — электромагнитное излучение."),
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."),
            ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
            ("Время", "explanation", "замедляется", "Время зависит от скорости."));
    }
}
