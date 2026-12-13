using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>Writing a card (spec B003, UC-1; criteria 2, 3, 4, 13).</summary>
public sealed class CardTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task Writes_card()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light));

        Assert.Equal(light, written.Id);
        Assert.False(written.Dry);
        Assert.False(written.CardWriting);
        WrittenCardView card = Assert.IsType<WrittenCardView>(written.Card);
        Assert.Equal("Свет — это излучение, которое видит глаз; его частицы — фотоны. Изучает свет Оптика.", card.Description);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(CardCheck.Pending, card.Check);
        Assert.Equal(4, card.Links.Count);
        Assert.Equal(card.Links.Select(l => l.To), written.Ways.Select(w => w.To));
        Assert.Equal(1, Hooks.CallsOf("card"));
    }
}
