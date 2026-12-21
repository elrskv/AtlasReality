using System.Net;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Cards;

/// <summary>
/// Step 5(3) of spec B004: a target the AI names by a knowledge that was merged is the last knowledge of the chain. The chain has two
/// steps, because the reconciliation of names already follows one step itself; only the handler's own walk reaches the end.
/// </summary>
public sealed class LinksMergedTargetsTests(TestDatabase database, CardChecksFactory factory)
    : LinksScenario(database, factory), IClassFixture<CardChecksFactory>
{
    [Fact]
    public async Task A_target_named_by_a_chain_of_merges_is_the_last_knowledge_of_the_chain()
    {
        int star = await StarAsync();
        string tag = Guid.NewGuid().ToString("N");
        int final = await KnowledgeAsync("ЦепьТретья" + tag, "ai");
        int middle = await MergedAsync("ЦепьВторая" + tag, final);
        string first = "ЦепьПервая" + tag;
        await MergedAsync(first, middle);
        AnswerLinksWith(LinksAnswer(
            (first, "structure", "включает", "Слитое знание."), ("Фотон", "structure", "состоит из", "Два.")));

        HttpResponseMessage response = await ProposeAsync(star);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(2, await LiveLinksAsync(star));
        Assert.Equal(1, await CountAsync("link", $"from_id = {star} AND to_id = {final} AND retired_at IS NULL"));
        Assert.Equal(
            0,
            await CountAsync("link", $"from_id = {star} AND to_id IN (SELECT id FROM atlas.knowledge WHERE merged_into_id IS NOT NULL)"));
        Assert.Equal(1, await ScalarAsync<long>("SELECT count(*) FROM atlas.knowledge WHERE title = $1", first));
    }

    // A knowledge with a name of its own that went into another.
    private Task<int> MergedAsync(string title, int into)
    {
        return ScalarAsync<int>(
            """
            WITH k AS (INSERT INTO atlas.knowledge (title, origin, merged_into_id) VALUES ($1, 'ai', $2) RETURNING id),
            n AS (INSERT INTO atlas.name (knowledge_id, name, norm, source) SELECT id, $1, atlas.norm($1), 'ai' FROM k)
            SELECT id FROM k
            """,
            title,
            into);
    }
}
