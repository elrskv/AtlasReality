using System.Net;
using System.Text.Json.Nodes;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Npgsql;

namespace Atlas.Tests.Cards;

/// <summary>
/// A star with no description but with live links (the traces of a probe): the write of its card retires them in its own transaction,
/// before the choice, so that the ways of the card are the links of the new card and nothing else (plan B003, finding 7, as changed).
/// </summary>
public sealed class CardLeftoverLinksTests(TestDatabase database, CardChecksFactory factory)
    : CardScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task The_leftover_links_are_retired_and_the_ways_are_exactly_the_links_of_the_new_card()
    {
        int star = await IdOfAsync("Музыка");
        int photon = await IdOfAsync("Фотон");
        int leftover = await InsertLeftoverAsync(star, photon);
        // The new card has a link to the very target the leftover points at, of the same kind: it is allowed only if the old one is retired
        AnswerCardWith(CardAnswer(
            "Музыка — это [[Фотон|звук]] и [[Оптика]].",
            ("Фотон", "cause", "следует из", "Один."),
            ("Оптика", "application", "изучается в", "Два."),
            ("Скорость света", "explanation", "имеет предел", "Три."),
            ("Масса", "structure", "состоит из", "Четыре.")));

        JsonNode posted = JsonNode.Parse(await (await WriteCardAsync(star)).Content.ReadAsStringAsync(Ct))!;
        JsonNode read = JsonNode.Parse(await (await GetAsync(star)).Content.ReadAsStringAsync(Ct))!;

        string[] expected = ["Масса", "Оптика", "Скорость света", "Фотон"];
        Assert.Equal(expected, NamesOf(posted["ways"]));
        Assert.Equal(expected, NamesOf(posted["card"]!["links"]));
        Assert.Equal(expected, NamesOf(read["ways"]));
        Assert.Equal(expected, NamesOf(read["card"]!["links"]));
        Assert.InRange(posted["ways"]!.AsArray().Count, 1, 6);
        Assert.Equal(1, await CountAsync("link", $"id = {leftover} AND retired_at IS NOT NULL"));
        Assert.Equal(4, await CountAsync("link", $"from_id = {star} AND retired_at IS NULL"));
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {photon} AND retired_at IS NULL AND id <> {leftover}"));
    }

    [Fact]
    public async Task An_answer_with_no_usable_link_is_a_502_and_leaves_the_leftover_as_it_was()
    {
        int star = await IdOfAsync("Масса");
        int photon = await IdOfAsync("Фотон");
        int leftover = await InsertLeftoverAsync(star, photon);
        // The only link of the card points at the star itself, so no link is left to write
        AnswerCardWith(CardAnswer("Масса — это [[Фотон|мера]].", ("Масса", "cause", "следует из", "Сам с собой.")));

        HttpResponseMessage response = await WriteCardAsync(star);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("ai-bad-answer", await ProblemTypeAsync(response));
        Assert.Equal(1, await CountAsync("link", $"id = {leftover} AND retired_at IS NULL"));
        Assert.Equal(0, await CountAsync("description", $"knowledge_id = {star}"));
    }

    private static string[] NamesOf(JsonNode? ways) =>
        [.. ways!.AsArray().Select(w => w!["name"]!.GetValue<string>()).Order(StringComparer.Ordinal)];

    // A live link of the first kind, from a generation that is already there, as a probe leaves them.
    private async Task<int> InsertLeftoverAsync(int from, int to)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            "INSERT INTO atlas.link (from_id, to_id, kind_id, origin, generation_id) " +
            "VALUES ($1, $2, 1, 'article', (SELECT min(id) FROM atlas.generation)) RETURNING id", connection)
        {
            Parameters = { new() { Value = from }, new() { Value = to } },
        };
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }
}
