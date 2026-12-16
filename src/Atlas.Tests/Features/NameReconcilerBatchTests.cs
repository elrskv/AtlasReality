using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Readers;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>The names of one text are reconciled with a fixed number of queries, with the same decisions as one by one (TD-14).</summary>
public sealed class NameReconcilerBatchTests(
    TestDatabase database, AtlasFactory factory) : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    // The names of the real draft that need every kind of the second look: an alias backed by a neighbour, a disambiguation page,
    // several articles under one name.
    private static readonly string[] OpenNames = ["Аакхеперура", "Тутмос III", "Орион", "Созвездие", "Бетельгейзе", "Амурские тигры"];

    [Fact]
    public async Task Names_that_need_the_second_look_cost_a_fixed_number_of_queries()
    {
        var counter = new CommandCounter();
        IReadOnlyList<Resolution> resolutions;
        await using (AtlasReadDbContext db = counter.ReadContext())
        {
            resolutions = await new NameReconciler(db).ResolveAsync(OpenNames, Ct);
        }

        // Norms, matches, then one query each for the meanings, the backing of the aliases and the scores
        Assert.True(counter.Count <= 5, $"{counter.Count} queries");
        Assert.Equal(ReconciliationOutcome.Synonym, resolutions[0].Outcome);
        Assert.Equal("Аменхотеп II", await TitleOfAsync(resolutions[0].KnowledgeId));
        Assert.Equal(ReconciliationOutcome.Ambiguous, resolutions[2].Outcome);
        Assert.StartsWith("Орион (", await TitleOfAsync(resolutions[2].KnowledgeId), StringComparison.Ordinal);
        Assert.Equal(ReconciliationOutcome.Ambiguous, resolutions[5].Outcome);
    }

    [Fact]
    public async Task Many_ambiguous_names_cost_as_many_queries_as_one()
    {
        string tag = Guid.NewGuid().ToString("N");
        int[] pair = await TwinsAsync(tag, "Общее");
        string[] names = [.. Enumerable.Range(0, 5).Select(i => $"Двойник{tag}{i}")];
        foreach (string name in names)
        {
            await NameAsync(pair[0], name);
            await NameAsync(pair[1], name);
        }

        (int one, _) = await CountedResolveAsync(names[..1]);
        (int many, IReadOnlyList<Resolution> resolutions) = await CountedResolveAsync(names);

        Assert.Equal(one, many);
        Assert.True(many <= 5, $"{many} queries");
        // Two names resolve to the same knowledge without disturbing each other; a tie is settled by the number
        Assert.All(resolutions, r => Assert.Equal((ReconciliationOutcome.Ambiguous, pair[0]), (r.Outcome, r.KnowledgeId!.Value)));
        Assert.Equal(names, resolutions.Select(r => r.Name));
    }

    [Fact]
    public async Task Each_ambiguous_name_is_settled_among_its_own_options()
    {
        string tag = Guid.NewGuid().ToString("N");
        int[] first = await TwinsAsync(tag, "Первые");
        int[] second = await TwinsAsync(tag, "Вторые");
        await NameAsync(first[0], $"Имя{tag}А");
        await NameAsync(first[1], $"Имя{tag}А");
        await NameAsync(second[0], $"Имя{tag}Б");
        await NameAsync(second[1], $"Имя{tag}Б");

        (_, IReadOnlyList<Resolution> resolutions) = await CountedResolveAsync([$"Имя{tag}Б", $"Имя{tag}А"]);

        Assert.Equal(second[0], resolutions[0].KnowledgeId);
        Assert.Equal(first[0], resolutions[1].KnowledgeId);
    }

    [Fact]
    public async Task Two_disambiguation_names_in_one_batch_each_get_their_own_meanings_or_fall_back_to_their_pages()
    {
        // "Орион" has meanings titled "Орион (...)"; the page "Железная дорога (значения)" has neither links nor such articles, so
        // its own page is the only option. Another open name stands between them.
        const string Bare = "Железная дорога (значения)";
        int page = await ScalarAsync<int>("SELECT knowledge_id FROM draft.article WHERE title = $1 AND record_kind = 1", Bare);
        string[] names = ["Созвездие", "Бетельгейзе", "Орион", "Амурские тигры", Bare];

        (int count, IReadOnlyList<Resolution> resolutions) = await CountedResolveAsync(names);

        Assert.True(count <= 5, $"{count} queries");
        Assert.Equal(ReconciliationOutcome.Ambiguous, resolutions[2].Outcome);
        Assert.StartsWith("Орион (", await TitleOfAsync(resolutions[2].KnowledgeId), StringComparison.Ordinal);
        Assert.Equal(ReconciliationOutcome.Ambiguous, resolutions[3].Outcome);
        Assert.Equal((ReconciliationOutcome.Ambiguous, page), (resolutions[4].Outcome, resolutions[4].KnowledgeId!.Value));
    }

    [Fact]
    public async Task No_names_give_no_resolutions()
    {
        (_, IReadOnlyList<Resolution> resolutions) = await CountedResolveAsync([]);

        Assert.Empty(resolutions);
    }

    [Fact]
    public async Task A_name_repeated_in_the_set_is_settled_once_and_keeps_its_places()
    {
        (_, IReadOnlyList<Resolution> resolutions) = await CountedResolveAsync(["Амурские тигры", "Свет", "Амурские тигры"]);

        Assert.Equal(["Амурские тигры", "Свет", "Амурские тигры"], resolutions.Select(r => r.Said));
        Assert.Equal(resolutions[0].KnowledgeId, resolutions[2].KnowledgeId);
        Assert.Equal(ReconciliationOutcome.Found, resolutions[1].Outcome);
    }

    private static async Task<(int Count, IReadOnlyList<Resolution> Resolutions)> CountedResolveAsync(string[] names)
    {
        var counter = new CommandCounter();
        await using AtlasReadDbContext db = counter.ReadContext();
        IReadOnlyList<Resolution> resolutions = await new NameReconciler(db).ResolveAsync(names, Ct);
        return (counter.Count, resolutions);
    }

    private async Task<string> TitleOfAsync(int? id) =>
        await ScalarAsync<string>("SELECT title FROM atlas.knowledge WHERE id = $1", id);

    // Two knowledge rows that no article backs, the lower number first.
    private async Task<int[]> TwinsAsync(string tag, string title)
    {
        const string Insert = "INSERT INTO atlas.knowledge (title, origin) VALUES ($1, 'ai') RETURNING id";
        int low = await ScalarAsync<int>(Insert, $"{title}{tag}А");
        int high = await ScalarAsync<int>(Insert, $"{title}{tag}Б");
        return [low, high];
    }

    private Task<int> NameAsync(int knowledgeId, string name)
    {
        return ScalarAsync<int>(
            "INSERT INTO atlas.name (knowledge_id, name, norm, source) VALUES ($1, $2, atlas.norm($2), 'ai') RETURNING id",
            knowledgeId,
            name);
    }
}
