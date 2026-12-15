using System.Text.Json.Nodes;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>A trial run of a card (spec B003, "Пробный прогон"; criterion 2): the same work and the same answer, nothing stays.</summary>
public sealed class CardDryTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    private const string Invented = "Звёздная пыль Эльдорадо";

    [Fact]
    public async Task A_dry_run_answers_a_card_and_stores_nothing()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(GoodCard());
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        WrittenKnowledgeView written = await ReadAsync<WrittenKnowledgeView>(await WriteCardAsync(light, "?dry=true"));

        Assert.True(written.Dry);
        Assert.False(written.CardWriting);
        WrittenCardView card = Assert.IsType<WrittenCardView>(written.Card);
        Assert.DoesNotContain("[[", card.Description, StringComparison.Ordinal);
        Assert.DoesNotContain('\n', card.Description);
        Assert.Equal(Verification.AiCreated, card.Verification);
        Assert.Equal(CardCheck.None, card.Check);
        Assert.InRange(card.Links.Count, 1, 6);
        Assert.All(card.Links, w => Assert.False(
            string.IsNullOrEmpty(w.Family) || string.IsNullOrEmpty(w.Label) || string.IsNullOrEmpty(w.Claim) || w.Status is null));
        Assert.Equal(card.Links, written.Ways);
        Assert.Equal(1, Hooks.CallsOf("card"));
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task A_dry_run_and_a_write_give_one_answer_but_for_the_marks_of_a_trial()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(InventedCard());

        JsonNode dry = Parse(await (await WriteCardAsync(light, "?dry=true")).Content.ReadAsStringAsync(Ct));
        JsonNode real = Parse(await (await WriteCardAsync(light)).Content.ReadAsStringAsync(Ct));

        Assert.True(dry["dry"]!.GetValue<bool>());
        Assert.False(real["dry"]!.GetValue<bool>());
        Assert.Equal("none", dry["card"]!["check"]!.GetValue<string>());
        Assert.Equal("pending", real["card"]!["check"]!.GetValue<string>());
        // The knowledge a rolled-back transaction made has no number in the trial answer; in the real one it has
        JsonNode inventedDry = ByName(dry["ways"]!.AsArray(), Invented);
        JsonNode inventedReal = ByName(real["ways"]!.AsArray(), Invented);
        Assert.Null(inventedDry["to"]);
        Assert.True(inventedReal["to"]!.GetValue<int>() > 0);
        Assert.True(JsonNode.DeepEquals(WithoutMarks(dry), WithoutMarks(real)), $"trial: {WithoutMarks(dry)}\nwrite: {WithoutMarks(real)}");
    }

    [Fact]
    public async Task After_a_dry_run_the_reading_and_a_flight_have_no_empty_number()
    {
        int light = await IdOfAsync(Star);
        AnswerCardWith(InventedCard());
        await WriteCardAsync(light, "?dry=true");

        string read = await (await GetAsync(light)).Content.ReadAsStringAsync(Ct);
        HttpResponseMessage flight = await Client.PostAsJsonAsync("/api/trail/flights", new { to = light }, Ct);
        string arrival = await flight.Content.ReadAsStringAsync(Ct);

        Assert.True(flight.IsSuccessStatusCode, arrival);
        Assert.Null(Parse(read)["card"]);
        Assert.DoesNotContain("\"to\":null", read.Replace(" ", ""), StringComparison.Ordinal);
        Assert.DoesNotContain("\"to\":null", arrival.Replace(" ", ""), StringComparison.Ordinal);
    }

    private static string InventedCard()
    {
        return CardAnswer(
            "Свет — это [[Фотон|фотоны]] и ещё [[" + Invented + "|звёздная пыль]].",
            ("Фотон", "structure", "состоит из", "Свет состоит из фотонов."),
            (Invented, "kinship_dispute", "родственен", "Выдуманная связь для проверки."),
            ("Оптика", "application", "изучается в", "Свет изучает оптика."));
    }

    private static JsonNode Parse(string json) => JsonNode.Parse(json)!;

    private static JsonNode ByName(JsonArray ways, string name) => ways.Single(w => w!["name"]!.GetValue<string>() == name)!;

    // What a trial and a write do not share: the marks themselves and the numbers of what the trial rolled back.
    private static JsonNode WithoutMarks(JsonNode answer)
    {
        JsonNode copy = JsonNode.Parse(answer.ToJsonString())!;
        copy.AsObject().Remove("dry");
        JsonNode card = copy["card"]!;
        card.AsObject().Remove("check");
        foreach (JsonNode? way in copy["ways"]!.AsArray().Concat(card["links"]!.AsArray()).Concat(card["mentions"]!.AsArray()))
        {
            way!.AsObject().Remove("to");
        }

        return copy;
    }
}
