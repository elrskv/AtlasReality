using Atlas.Application.Features.Questions;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Domain;

/// <summary>Criterion 15: every point of the rule on names from the real draft of the test copy.</summary>
public sealed class NameReconcilerTests(AtlasFactory factory) : IClassFixture<AtlasFactory>, IAsyncLifetime
{
    private AsyncServiceScope _scope;

    private INameReconciler Reconciler => _scope.ServiceProvider.GetRequiredService<INameReconciler>();

    public ValueTask InitializeAsync()
    {
        _scope = factory.Services.CreateAsyncScope();
        return ValueTask.CompletedTask;
    }

    public ValueTask DisposeAsync() => _scope.DisposeAsync();

    [Fact]
    public async Task A_title_is_found() =>
        Assert.Equal((ReconciliationOutcome.Found, "Свет"), await ResolveAsync("Свет"));

    [Fact]
    public async Task A_redirect_to_one_article_is_a_synonym() =>
        Assert.Equal((ReconciliationOutcome.Synonym, "Гравитация"), await ResolveAsync("Всемирное_тяготение"));

    [Fact]
    public async Task A_wikidata_alias_with_a_neighbour_linking_to_it_is_a_synonym() =>
        Assert.Equal((ReconciliationOutcome.Synonym, "Аменхотеп II"), await ResolveAsync("Аакхеперура", "Тутмос III"));

    [Fact]
    public async Task A_star_given_as_the_neighbour_settles_the_name_as_if_the_text_had_named_it()
    {
        AtlasReadDbContext db = _scope.ServiceProvider.GetRequiredService<AtlasReadDbContext>();
        CancellationToken ct = TestContext.Current.CancellationToken;
        int star = await db.Knowledge.Where(k => k.Title == "Тутмос III").Select(k => k.Id).SingleAsync(ct);

        IReadOnlyList<Resolution> resolutions = await Reconciler.ResolveAsync(["Аакхеперура"], [star], ct);

        Assert.Equal(ReconciliationOutcome.Synonym, resolutions[0].Outcome);
        string title = await db.Knowledge
            .Where(k => k.Id == resolutions[0].KnowledgeId)
            .Select(k => k.Title)
            .SingleAsync(TestContext.Current.CancellationToken);
        Assert.Equal("Аменхотеп II", title);
    }

    [Fact]
    public async Task The_old_overload_has_no_neighbours()
    {
        IReadOnlyList<Resolution> alone = await Reconciler.ResolveAsync(["Аакхеперура"], TestContext.Current.CancellationToken);
        IReadOnlyList<Resolution> none = await Reconciler.ResolveAsync(["Аакхеперура"], [], TestContext.Current.CancellationToken);

        Assert.Equal(ReconciliationOutcome.Created, alone[0].Outcome);
        Assert.Equal(alone[0].Outcome, none[0].Outcome);
    }

    [Fact]
    public async Task A_wikidata_alias_without_such_a_neighbour_is_created()
    {
        Resolution resolution = (await ResolveAllAsync("Аакхеперура", "Свет"))[0];

        Assert.Equal(ReconciliationOutcome.Created, resolution.Outcome);
        Assert.Null(resolution.KnowledgeId);
    }

    [Fact]
    public async Task Several_articles_under_the_name_are_ambiguous_and_one_is_chosen()
    {
        (ReconciliationOutcome outcome, string title) = await ResolveAsync("Амурские тигры");

        Assert.Equal(ReconciliationOutcome.Ambiguous, outcome);
        Assert.NotEmpty(title);
    }

    [Fact]
    public async Task A_disambiguation_page_is_settled_among_its_meanings()
    {
        (ReconciliationOutcome outcome, string title) = await ResolveAsync("Орион", "Созвездие", "Бетельгейзе");

        Assert.Equal(ReconciliationOutcome.Ambiguous, outcome);
        Assert.StartsWith("Орион (", title, StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_unknown_name_is_created() =>
        Assert.Equal(ReconciliationOutcome.Created, (await ResolveAllAsync("Квазикристаллический бублик Эльдорадо"))[0].Outcome);

    [Fact]
    public async Task The_same_name_twice_resolves_once_and_order_is_kept()
    {
        IReadOnlyList<Resolution> resolutions = await ResolveAllAsync("Свет", "Фотон", "Свет");

        Assert.Equal(["Свет", "Фотон", "Свет"], resolutions.Select(r => r.Said));
        Assert.Equal(resolutions[0].KnowledgeId, resolutions[2].KnowledgeId);
    }

    private Task<IReadOnlyList<Resolution>> ResolveAllAsync(params string[] names) =>
        Reconciler.ResolveAsync(names, TestContext.Current.CancellationToken);

    /// <summary>The outcome and the title of the chosen knowledge for the first name; the rest are its neighbours.</summary>
    private async Task<(ReconciliationOutcome, string)> ResolveAsync(params string[] names)
    {
        Resolution first = (await ResolveAllAsync(names))[0];
        AtlasReadDbContext db = _scope.ServiceProvider.GetRequiredService<AtlasReadDbContext>();
        string title = first.KnowledgeId is { } id
            ? await db.Knowledge.Where(k => k.Id == id).Select(k => k.Title).SingleAsync(TestContext.Current.CancellationToken)
            : "";
        return (first.Outcome, title);
    }
}
