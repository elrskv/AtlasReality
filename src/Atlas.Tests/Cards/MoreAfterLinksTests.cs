using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>"More" after the links were proposed and the card was written (spec B004, criterion 9).</summary>
public sealed class MoreAfterLinksTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_target_of_a_retired_proposed_link_named_by_more_is_dropped_and_the_others_are_written()
    {
        int star = await StarAsync();
        AnswerLinksWith(GoodLinks("Новое" + Guid.NewGuid().ToString("N")));
        Assert.True((await ProposeAsync(star)).IsSuccessStatusCode);
        AnswerCardAndMore(
            CardAnswer(
                "О свете говорят [[Скорость света|скорость]] и [[Масса|массу]].",
                ("Скорость света", "explanation", "имеет предел", "Скорость света в вакууме постоянна."),
                ("Масса", "explanation", "не имеет", "У фотона нет массы покоя."),
                ("Время", "explanation", "замедляется", "Время зависит от скорости.")),
            MoreAnswerJson(
                "Ещё свет несёт [[Энергия|энергию]].",
                ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
                ("Энергия", "structure", "несёт", "Свет переносит энергию.")));
        await WriteCardAsync(star);
        int photon = await IdOfAsync("Фотон");
        int energy = await IdOfAsync("Энергия");
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {photon} AND retired_at IS NOT NULL"));

        HttpResponseMessage more = await Client.PostAsync($"/api/knowledge/{star}/card/more", null, Ct);

        Assert.True(more.IsSuccessStatusCode);
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {photon}"));
        Assert.Equal(0, await CountAsync("link", $"from_id = {star} AND to_id = {photon} AND retired_at IS NULL"));
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {energy} AND retired_at IS NULL"));
    }
}
