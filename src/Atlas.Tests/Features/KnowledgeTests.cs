using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Readers;
using Atlas.Tests.Infrastructure;
using Npgsql;

namespace Atlas.Tests.Features;

/// <summary>Scenario 3 (criterion 10): a knowledge as the sky shows it.</summary>
public sealed class KnowledgeTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_knowledge_without_a_card_shows_the_first_ways_from_the_fog()
    {
        KnowledgeView light = await GetAsync(await IdOfAsync("Свет"));

        Assert.Equal("Свет", light.Name);
        Assert.Equal(KnowledgeOrigin.Wikipedia, light.Origin);
        Assert.NotNull(light.Kind);
        Assert.NotEmpty(light.LargeAreas);
        Assert.InRange(light.AreaNodes.Count, 0, 4);
        Assert.True(light.Generality > 100);
        Assert.False(string.IsNullOrWhiteSpace(light.ArticleStart));
        Assert.Null(light.Card);
        Assert.Equal(KnowledgeReader.FirstWays, light.Ways.Count);
        Assert.All(light.Ways, w => Assert.Null(w.Family));
        Assert.Equal(light.Ways.Count, light.Ways.Select(w => w.To).Distinct().Count());
        Assert.True(light.FogCount > 0);
    }

    [Fact]
    public async Task A_knowledge_with_a_card_shows_its_links_first()
    {
        KnowledgeView entropy = await GetAsync(await IdOfAsync("Энтропия"));

        Assert.NotNull(entropy.Card);
        Assert.NotEmpty(entropy.Card.Description);
        Assert.Equal(Verification.AiCreated, entropy.Card.Verification);
        Assert.NotEmpty(entropy.Card.Links);
        Assert.All(entropy.Card.Links, l => Assert.False(string.IsNullOrEmpty(l.Family)));
        Assert.Equal(entropy.Card.Links, entropy.Ways.Take(entropy.Card.Links.Count));
        Assert.DoesNotContain(entropy.Ways.Skip(entropy.Card.Links.Count), w => w.Family is not null);
        Assert.Equal(entropy.Ways.Count, entropy.Ways.Select(w => w.To).Distinct().Count());
    }

    [Fact]
    public async Task A_star_with_a_card_shows_exactly_the_links_of_the_card_even_when_there_are_few()
    {
        int light = await IdOfAsync("Свет");
        int[] targets = await AddCardAsync(light, 3);

        KnowledgeView view = await GetAsync(light);

        Assert.NotNull(view.Card);
        Assert.Equal(targets.Length, view.Card.Links.Count);
        // The first link was written with a kind of the last family on the compass: it comes last (family position, then age)
        Assert.Equal([.. targets.Skip(1), targets[0]], view.Ways.Select(w => w.To));
        Assert.Equal(view.Card.Links, view.Ways);
        Assert.True(view.Ways.Count < KnowledgeReader.FirstWays);
        // The fog holds the candidates that are not links of the card
        Assert.Equal(
            await ScalarAsync<int>($"""
                SELECT count(*)::int FROM draft.candidate c
                JOIN draft.article t ON t.knowledge_id = c.to_id AND t.record_kind = 0
                LEFT JOIN draft.kind k ON k.knowledge_id = c.to_id
                WHERE c.from_id = {light} AND k.kind IS DISTINCT FROM 'service' AND c.to_id <> ALL(ARRAY[{string.Join(",", targets)}])
                """),
            view.FogCount);
    }

    [Fact]
    public async Task The_card_text_comes_without_the_wiki_markup_of_its_links()
    {
        // BUG-008: the cards the probe wrote keep their links inline as [[target|label]]; the service gives the text to read
        int light = await IdOfAsync("Свет");
        await AddCardAsync(light, 1, "Свет — [[Электромагнитное излучение|излучение]], видимое глазом; см. [[Оптика]].");

        KnowledgeView view = await GetAsync(light);

        Assert.Equal("Свет — излучение, видимое глазом; см. Оптика.", view.Card?.Description);
    }

    [Fact]
    public async Task A_star_without_a_card_shows_twelve_ways_by_the_rule()
    {
        KnowledgeView light = await GetAsync(await IdOfAsync("Свет"));

        Assert.Null(light.Card);
        Assert.Equal(12, light.Ways.Count);
    }

    /// <summary>
    /// Gives the knowledge a current card with links to its first candidates, in the order written; the first link has a kind of
    /// the last family on the compass, the others of the first. The clean-up removes the rows afterwards.
    /// </summary>
    private async Task<int[]> AddCardAsync(int knowledgeId, int links, string body = "test card")
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            WITH g AS (INSERT INTO atlas.generation (purpose, model) VALUES ('card', 'test') RETURNING id),
            d AS (
                INSERT INTO atlas.description (knowledge_id, generation_id, body)
                SELECT {knowledgeId}, id, @body FROM g RETURNING id),
            t AS (
                SELECT c.to_id, row_number() OVER (ORDER BY c.to_id) AS n FROM draft.candidate c JOIN atlas.knowledge k ON k.id = c.to_id
                WHERE c.from_id = {knowledgeId} AND c.to_id <> {knowledgeId} ORDER BY c.to_id LIMIT {links}),
            first_kind AS (
                SELECT k.id FROM atlas.link_kind k JOIN atlas.link_family f ON f.id = k.family_id ORDER BY f.position, k.id LIMIT 1),
            last_kind AS (
                SELECT k.id FROM atlas.link_kind k JOIN atlas.link_family f ON f.id = k.family_id ORDER BY f.position DESC, k.id LIMIT 1),
            l AS (
                INSERT INTO atlas.link (from_id, to_id, kind_id, origin, generation_id)
                SELECT {knowledgeId}, t.to_id, CASE WHEN t.n = 1 THEN (SELECT id FROM last_kind) ELSE (SELECT id FROM first_kind) END,
                    'ai', g.id
                FROM t, g ORDER BY t.n RETURNING to_id, id)
            SELECT to_id FROM l ORDER BY id
            """, connection);
        command.Parameters.AddWithValue("body", body);
        var ids = new List<int>();
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(Ct);
        while (await reader.ReadAsync(Ct))
        {
            ids.Add(reader.GetInt32(0));
        }
        return ids.Count == links ? [.. ids] : throw new InvalidOperationException("the test copy has too few candidates for Свет");
    }

    [Fact]
    public async Task A_knowledge_outside_the_registry_has_no_article_and_no_ways()
    {
        QuestionView asked = await ReadAsync<QuestionView>(
            await Client.PostAsJsonAsync("/api/questions", new { question = "Вопрос с выдуманным знанием" }, Ct));
        RouteStepView invented = asked.Route.Single(s => s.Outcome == ReconciliationOutcome.Created);

        KnowledgeView knowledge = await GetAsync(invented.KnowledgeId);

        Assert.Equal(invented.Name, knowledge.Name);
        Assert.Equal(KnowledgeOrigin.Ai, knowledge.Origin);
        Assert.Null(knowledge.Kind);
        Assert.Null(knowledge.ArticleStart);
        Assert.Empty(knowledge.Ways);
        Assert.Equal(0, knowledge.FogCount);
        Assert.Empty(knowledge.LargeAreas);
        Assert.Null(knowledge.Card);
    }

    [Fact]
    public async Task An_unknown_knowledge_is_not_found()
    {
        HttpResponseMessage response = await Client.GetAsync("/api/knowledge/2000000000", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("not-found", await ProblemTypeAsync(response));
    }

    private async Task<KnowledgeView> GetAsync(int id) => await ReadAsync<KnowledgeView>(await Client.GetAsync($"/api/knowledge/{id}", Ct));
}
