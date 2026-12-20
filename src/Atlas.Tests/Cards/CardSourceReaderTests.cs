using Atlas.Application.Features.Cards;
using Atlas.Tests.Features;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Atlas.Tests.Cards;

/// <summary>What the request for a card reads about the star, on the test copy (plan B003, "CardSourceReader").</summary>
public sealed class CardSourceReaderTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_star_with_an_article_has_its_start_and_up_to_a_hundred_candidates_with_titles()
    {
        int light = await IdOfAsync("Свет");

        CardSource source = (await ReadAsync(light))!;

        Assert.Equal("Свет", source.Title);
        Assert.False(string.IsNullOrWhiteSpace(source.ArticleStart));
        Assert.InRange(source.Candidates.Count, 12, 100);
        Assert.Equal(source.Candidates.Count, source.Candidates.Select(c => c.Id).Distinct().Count());
        Assert.DoesNotContain(source.Candidates, c => c.Id == light || string.IsNullOrWhiteSpace(c.Title));
        Assert.Equal(
            await ScalarAsync<string>($"SELECT title FROM atlas.knowledge WHERE id = {source.Candidates[0].Id}"),
            source.Candidates[0].Title);
    }

    [Fact]
    public async Task The_families_come_in_the_order_of_the_compass()
    {
        CardSource source = (await ReadAsync(await IdOfAsync("Свет")))!;

        Assert.NotEmpty(source.Families);
        string[] expected = [.. (await FamilyCodesAsync())];
        Assert.Equal(expected, source.Families.Select(f => f.Code));
        Assert.All(source.Families, f => Assert.False(string.IsNullOrWhiteSpace(f.Label)));
    }

    [Fact]
    public async Task A_star_without_links_takes_nobody_and_a_star_with_a_probe_card_takes_its_targets()
    {
        CardSource light = (await ReadAsync(await IdOfAsync("Свет")))!;
        int entropy = await IdOfAsync("Энтропия");
        CardSource withCard = (await ReadAsync(entropy))!;
        int[] live = await LiveTargetsAsync(entropy);

        Assert.Empty(light.Taken);
        Assert.NotEmpty(live);
        Assert.Equal(live.Order(), withCard.Taken.Order());
    }

    [Fact]
    public async Task A_knowledge_outside_the_registry_has_no_article_no_candidates_and_no_links()
    {
        int id = await ScalarAsync<int>("""
            WITH k AS (INSERT INTO atlas.knowledge (title, origin) VALUES ('Выдуманное знание для чтения источника', 'ai') RETURNING id)
            SELECT id FROM k
            """);

        CardSource source = (await ReadAsync(id))!;

        Assert.Equal("Выдуманное знание для чтения источника", source.Title);
        Assert.Null(source.ArticleStart);
        Assert.Empty(source.Candidates);
        Assert.Empty(source.Taken);
        Assert.NotEmpty(source.Families);
    }

    [Fact]
    public async Task A_number_that_is_not_a_knowledge_has_no_source() => Assert.Null(await ReadAsync(int.MaxValue));

    [Fact]
    public async Task The_links_of_the_article_are_all_of_them_not_only_the_first_hundred()
    {
        int light = await IdOfAsync("Свет");
        CardSource source = (await ReadAsync(light))!;
        int beyond = await ScalarAsync<int>($"""
            SELECT c.to_id FROM draft.candidate c
            WHERE c.from_id = {light} AND c.to_id <> ALL(ARRAY[{string.Join(",", source.Candidates.Select(c => c.Id))}])
            ORDER BY c.to_id LIMIT 1
            """);
        int stranger = await ScalarAsync<int>($"""
            SELECT k.id FROM atlas.knowledge k
            WHERE NOT EXISTS (SELECT 1 FROM draft.candidate c WHERE c.from_id = {light} AND c.to_id = k.id) AND k.id <> {light}
            ORDER BY k.id LIMIT 1
            """);
        int[] asked = [source.Candidates[0].Id, beyond, stranger];

        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        IReadOnlySet<int> found = await scope.ServiceProvider
            .GetRequiredService<ICardSourceReader>()
            .ArticleLinksAsync(light, asked, Ct);

        Assert.Equal(new[] { source.Candidates[0].Id, beyond }.Order(), found.Order());
    }

    [Fact]
    public async Task A_star_without_proposed_links_has_an_empty_proposed_list()
    {
        CardSource light = (await ReadAsync(await IdOfAsync("Свет")))!;
        CardSource withCard = (await ReadAsync(await IdOfAsync("Энтропия")))!;

        Assert.Empty(light.Proposed);
        Assert.Empty(withCard.Proposed);
    }

    [Fact]
    public async Task The_proposed_list_has_the_live_targets_of_links_with_their_titles_and_leaves_traces_and_retired_ones_out()
    {
        int star = await ScalarAsync<int>(
            "INSERT INTO atlas.knowledge (title, origin) VALUES ('Звезда для предложенных', 'ai') RETURNING id");
        await using NpgsqlConnection connection = await OpenAsync();
        int first = await LinkSeed.KnowledgeAsync(connection, "ai", Ct);
        int second = await LinkSeed.KnowledgeAsync(connection, "ai", Ct);
        int retired = await LinkSeed.KnowledgeAsync(connection, "ai", Ct);
        int trace = await LinkSeed.KnowledgeAsync(connection, "ai", Ct);
        List<int> links = await LinkSeed.LinksAsync(connection, star, "links", [first, second, retired], Ct);
        await LinkSeed.LinksAsync(connection, star, "card", [trace], Ct);
        await ScalarAsync<int>($"UPDATE atlas.link SET retired_at = now() WHERE id = {links[2]} RETURNING id");

        CardSource source = (await ReadAsync(star))!;

        Assert.Equal([first, second], source.Proposed.Select(c => c.Id));
        Assert.Equal(
            [await ScalarAsync<string>($"SELECT title FROM atlas.knowledge WHERE id = {first}")], [source.Proposed[0].Title]);
        Assert.Equal(new[] { first, second, trace }.Order(), source.Taken.Order());
    }

    private async Task<CardSource?> ReadAsync(int id)
    {
        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ICardSourceReader>().ReadAsync(id, Ct);
    }

    private async Task<string[]> FamilyCodesAsync()
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand("SELECT code FROM atlas.link_family ORDER BY position, id", connection);
        var codes = new List<string>();
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(Ct);
        while (await reader.ReadAsync(Ct))
        {
            codes.Add(reader.GetString(0));
        }

        return [.. codes];
    }

    private async Task<int[]> LiveTargetsAsync(int id)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand(
            $"SELECT to_id FROM atlas.link WHERE from_id = {id} AND retired_at IS NULL", connection);
        var ids = new List<int>();
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(Ct);
        while (await reader.ReadAsync(Ct))
        {
            ids.Add(reader.GetInt32(0));
        }

        return [.. ids];
    }
}
