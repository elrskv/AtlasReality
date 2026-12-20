using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Ai;
using Atlas.Application.Features.Questions;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Atlas.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>The rows of proposed links and the origin of each, on the test copy in a transaction that is rolled back (plan B004).</summary>
public sealed class LinksOriginTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_target_among_the_links_of_the_article_is_both_and_any_other_is_ai()
    {
        (int star, int inArticle, int outside) = await ThreeKnowledgeAsync();
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        AttachedLinks attached = await AttachAsync(star, [inArticle], "own", Found(inArticle), Found(outside));

        Assert.Equal(GenerationPurpose.Links, attached.Generation.Purpose);
        Assert.Equal(LinksPrompt.Version, attached.Generation.PromptVersion);
        Assert.Equal(star, attached.Generation.KnowledgeId);
        Assert.Equal("""{"links":[]}""", attached.Generation.RawOutput);
        Assert.Equal([LinkOrigin.Both, LinkOrigin.Ai], attached.Links.Select(l => l.Link.Origin));
        Assert.All(attached.Links, l => Assert.Equal(star, l.Link.FromId));
        Assert.All(attached.Links, l => Assert.Equal(Verification.AiCreated, l.Claim.Verification));
        Assert.All(attached.Links, l => Assert.Equal(ReconciliationContext.Link, l.Reconciliation.Context));
        Assert.Empty(attached.Created);
        Assert.Equal(before, await AtlasRowsAsync());
    }

    [Fact]
    public async Task An_unsolicited_source_list_makes_the_origin_both_not_article()
    {
        (int star, int inArticle, int outside) = await ThreeKnowledgeAsync();

        AttachedLinks attached = await AttachAsync(star, [inArticle], "list", Found(inArticle), Found(outside));

        Assert.Equal([LinkOrigin.Both, LinkOrigin.Ai], attached.Links.Select(l => l.Link.Origin));
    }

    [Fact]
    public async Task A_new_name_is_a_new_knowledge_with_the_origin_ai()
    {
        (int star, int inArticle, _) = await ThreeKnowledgeAsync();
        const string name = "Новое знание для предложенных связей";

        var fresh = new Resolution(name, name, ReconciliationOutcome.Created, null, "новое знание для предложенных связей");

        AttachedLinks attached = await AttachAsync(star, [inArticle], "own", fresh);

        Assert.Equal(LinkOrigin.Ai, Assert.Single(attached.Links).Link.Origin);
        Knowledge created = Assert.Single(attached.Created);
        Assert.Equal(KnowledgeOrigin.Ai, created.Origin);
        Assert.Equal(name, created.Title);
    }

    // The links are made the way the handler makes them: the answer through the parser, which says no link is from the list.
    private async Task<AttachedLinks> AttachAsync(int star, int[] article, string source, params Resolution[] targets)
    {
        short family = await ScalarAsync<short>("SELECT min(id) FROM atlas.link_family");
        string items = string.Join(",", targets.Select(t =>
            $$"""{"to": "{{t.Said}}", "family": "context", "kind": "вид теста", "claim": "Утверждение.", "source": "{{source}}"}"""));
        LinksAnswer answer = LinksAnswerParser.Parse($$"""{"links": [{{items}}]}""", ["context"], _ => { });
        CardLinkRow[] rows = [.. answer.Links.Select((l, i) => new CardLinkRow(l, family, targets[i]))];

        await using AsyncServiceScope scope = Factory.Services.CreateAsyncScope();
        IAtlasDb db = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        await using IWriteTransaction transaction = await scope.ServiceProvider.GetRequiredService<IWriteTransactions>().BeginAsync(Ct);
        INameSettling names = scope.ServiceProvider.GetRequiredService<INameSettling>();
        var cardRows = new CardRows(db, names, new ArticleOf(article), TimeProvider.System);
        LinkKindMap kinds = await cardRows.LockKindsAsync(transaction, rows, Ct);
        var input = new LinksRowsInput(star, LinksPrompt.Version, new AiReply("test", "text", 7, "{}"), """{"links":[]}""", rows);

        AttachedLinks attached = await cardRows.AttachLinksAsync(input, kinds, Ct);
        await db.SaveChangesAsync(Ct);
        Assert.True(await db.Links.AnyAsync(l => l.GenerationId == attached.Generation.Id, Ct));
        return attached;
    }

    private static Resolution Found(int id) => new("Цель " + id, "Цель " + id, ReconciliationOutcome.Found, id);

    private async Task<(int Star, int First, int Second)> ThreeKnowledgeAsync()
    {
        int star = await IdOfAsync("Свет");
        int first = await ScalarAsync<int>($"SELECT id FROM atlas.knowledge WHERE id <> {star} ORDER BY id LIMIT 1");
        int second = await ScalarAsync<int>($"SELECT id FROM atlas.knowledge WHERE id > {first} AND id <> {star} ORDER BY id LIMIT 1");
        return (star, first, second);
    }

    // The links of the article of the star, as the test says they are.
    private sealed class ArticleOf(int[] ids) : ICardSourceReader
    {
        public Task<CardSource?> ReadAsync(int id, CancellationToken ct) => throw new NotSupportedException();

        public Task<IReadOnlySet<int>> ArticleLinksAsync(int id, IReadOnlyCollection<int> targets, CancellationToken ct) =>
            Task.FromResult<IReadOnlySet<int>>(targets.Where(ids.Contains).ToHashSet());
    }
}
