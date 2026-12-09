using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Readers;
using Atlas.Tests.Infrastructure;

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
