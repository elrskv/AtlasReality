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
    public async Task A_card_of_the_probe_is_not_checked_not_extended_and_has_nothing_corrected()
    {
        KnowledgeView entropy = await GetAsync(await IdOfAsync("Энтропия"));

        Assert.NotNull(entropy.Card);
        Assert.Equal(CardCheck.None, entropy.Card.Check);
        Assert.False(entropy.Card.Extended);
        Assert.Empty(entropy.Card.Corrections);
        Assert.False(entropy.CardWriting);
        // The probe wrote a claim for each link of its cards
        Assert.All(entropy.Card.Links, l => Assert.False(string.IsNullOrEmpty(l.Claim)));
    }

    [Fact]
    public async Task A_star_without_a_card_has_ways_without_claims_and_statuses()
    {
        KnowledgeView light = await GetAsync(await IdOfAsync("Свет"));

        Assert.All(light.Ways, w => Assert.True(w.Claim is null && w.Status is null));
    }

    [Fact]
    public async Task The_mentions_are_the_marked_pieces_whose_names_the_reconciliation_resolved()
    {
        int light = await IdOfAsync("Свет");
        int entropy = await IdOfAsync("Энтропия");
        await AddCardAsync(light, 1, "Рядом [[Энтропия]], [[Неизвестное|нечто]] и [[Свет|светом]].");
        await AddReconciliationAsync(light, "Энтропия", entropy);
        await AddReconciliationAsync(light, "Свет", light);

        KnowledgeView view = await GetAsync(light);

        Assert.Equal("Рядом Энтропия, нечто и светом.", view.Card?.Description);
        // "Рядом " is 6 characters, "Энтропия" 8, ", нечто и " 10, "светом" 6; the unresolved "нечто" gives no mention
        Assert.Equal([new Mention(6, 8, entropy), new Mention(24, 6, light)], view.Card?.Mentions);
    }

    [Fact]
    public async Task A_way_of_the_card_carries_the_newest_claim_of_its_link_with_the_status()
    {
        int light = await IdOfAsync("Свет");
        int[] targets = await AddCardAsync(light, 1);
        await AddClaimAsync(light, targets[0], "Старое утверждение.", "hypothesis");
        await AddClaimAsync(light, targets[0], "Новое утверждение.", "theory");

        Way way = Assert.Single((await GetAsync(light)).Card!.Links);

        Assert.Equal("Новое утверждение.", way.Claim);
        Assert.Equal(EpistemicStatus.Theory, way.Status);
    }

    [Fact]
    public async Task A_description_written_by_more_marks_the_card_as_extended()
    {
        int light = await IdOfAsync("Свет");
        await AddCardAsync(light, 1);
        await SetPromptVersionAsync(light, "product-card-more-1");

        KnowledgeView view = await GetAsync(light);

        Assert.True(view.Card?.Extended);
        // Written by the service, no state in memory, and no rescan has run on this factory: the sky is told to keep asking
        Assert.Equal(CardCheck.Pending, view.Card?.Check);
    }

    [Fact]
    public async Task The_corrections_of_the_second_pass_are_read_from_its_reply()
    {
        int light = await IdOfAsync("Свет");
        await AddCardAsync(light, 1);
        const string reply = """{"fixes": [], "links": [], "corrections": ["Год исправлен.", 5]}""";
        await SetPromptVersionAsync(light, "product-verify-1", "verify", reply);

        KnowledgeView view = await GetAsync(light);

        Assert.Equal(["Год исправлен."], view.Card?.Corrections);
    }

    [Fact]
    public async Task The_corrections_are_cleaned_as_the_parser_cleans_them()
    {
        int light = await IdOfAsync("Свет");
        await AddCardAsync(light, 1);
        string many = string.Join(", ", Enumerable.Range(1, 25).Select(i => $"\"Правка {i}.\""));
        string reply = $$"""{"fixes": [], "links": [], "corrections": ["  Первая.  ", "", "{{new string('я', 400)}}", {{many}}]}""";
        await SetPromptVersionAsync(light, "product-verify-1", "verify", reply);

        KnowledgeView view = await GetAsync(light);

        IReadOnlyList<string> corrections = view.Card!.Corrections;
        Assert.Equal(20, corrections.Count);
        Assert.Equal("Первая.", corrections[0]);
        Assert.Equal(new string('я', 300), corrections[1]);
        Assert.Equal("Правка 18.", corrections[^1]);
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

    /// <summary>A reconciliation row of the current description of the knowledge: the marked name resolved to a knowledge.</summary>
    private async Task AddReconciliationAsync(int knowledgeId, string said, int target)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            INSERT INTO atlas.reconciliation (generation_id, context, said, outcome, knowledge_id)
            SELECT d.generation_id, 'description', @said, 'found', {target}
            FROM atlas.description d WHERE d.knowledge_id = {knowledgeId} AND d.is_current
            """, connection);
        command.Parameters.AddWithValue("said", said);
        await command.ExecuteNonQueryAsync(Ct);
    }

    /// <summary>A claim of the live link of the knowledge to the target.</summary>
    private async Task AddClaimAsync(int knowledgeId, int target, string body, string status)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            INSERT INTO atlas.claim (link_id, body, epistemic_status, verification, generation_id)
            SELECT l.id, @body, '{status}', 'ai_created', l.generation_id
            FROM atlas.link l WHERE l.from_id = {knowledgeId} AND l.to_id = {target} AND l.retired_at IS NULL
            """, connection);
        command.Parameters.AddWithValue("body", body);
        await command.ExecuteNonQueryAsync(Ct);
    }

    /// <summary>Gives the call that wrote the current description of the knowledge another prompt version, purpose and reply.</summary>
    private async Task SetPromptVersionAsync(int knowledgeId, string version, string purpose = "card", string? reply = null)
    {
        await using NpgsqlConnection connection = await OpenAsync();
        await using var command = new NpgsqlCommand($"""
            UPDATE atlas.generation g SET prompt_version = @version, purpose = '{purpose}', raw_output = @reply::jsonb
            FROM atlas.description d WHERE d.generation_id = g.id AND d.knowledge_id = {knowledgeId} AND d.is_current
            """, connection);
        command.Parameters.AddWithValue("version", version);
        command.Parameters.AddWithValue("reply", (object?)reply ?? DBNull.Value);
        await command.ExecuteNonQueryAsync(Ct);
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
