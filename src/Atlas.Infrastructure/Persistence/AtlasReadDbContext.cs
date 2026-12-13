using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Reads: the author's layer and the tables of the draft the product reads. No tracking, no saving (backend
/// standard, section 7). The draft is made by the loading scripts, not by migrations.
/// </summary>
public sealed class AtlasReadDbContext(DbContextOptions<AtlasReadDbContext> options) : DbContext(options), IAtlasReadDb
{
    /// <summary>Table <c>atlas.knowledge</c>.</summary>
    public IQueryable<Knowledge> Knowledge => Set<Knowledge>();

    /// <summary>Table <c>atlas.name</c>.</summary>
    public IQueryable<KnowledgeName> Names => Set<KnowledgeName>();

    /// <summary>Table <c>atlas.generation</c>: the version of the prompt and the reply of a call.</summary>
    public IQueryable<Generation> Generations => Set<Generation>();

    /// <summary>Table <c>atlas.description</c>.</summary>
    public IQueryable<Description> Descriptions => Set<Description>();

    /// <summary>Table <c>atlas.link_family</c>.</summary>
    public IQueryable<LinkFamily> LinkFamilies => Set<LinkFamily>();

    /// <summary>Table <c>atlas.link_kind</c>.</summary>
    public IQueryable<LinkKind> LinkKinds => Set<LinkKind>();

    /// <summary>Table <c>atlas.link</c>.</summary>
    public IQueryable<Link> Links => Set<Link>();

    /// <summary>Table <c>atlas.claim</c>.</summary>
    public IQueryable<Claim> Claims => Set<Claim>();

    /// <summary>Table <c>atlas.question</c>.</summary>
    public IQueryable<Question> Questions => Set<Question>();

    /// <summary>Table <c>atlas.route_step</c>.</summary>
    public IQueryable<RouteStep> RouteSteps => Set<RouteStep>();

    /// <summary>Table <c>atlas.reconciliation</c>.</summary>
    public IQueryable<Reconciliation> Reconciliations => Set<Reconciliation>();

    /// <summary>Table <c>atlas.visit</c>.</summary>
    public IQueryable<Visit> Visits => Set<Visit>();

    /// <summary>View <c>atlas.name_lookup</c>: every name from the draft and from the author's layer.</summary>
    public IQueryable<NameLookup> NameLookup => Set<NameLookup>();

    /// <summary>Table <c>draft.article</c>.</summary>
    public IQueryable<DraftArticle> Articles => Set<DraftArticle>();

    /// <summary>Table <c>draft.name</c>.</summary>
    public IQueryable<DraftName> DraftNames => Set<DraftName>();

    /// <summary>Table <c>draft.candidate</c>.</summary>
    public IQueryable<DraftCandidate> Candidates => Set<DraftCandidate>();

    /// <summary>Table <c>draft.kind</c>.</summary>
    public IQueryable<DraftKind> Kinds => Set<DraftKind>();

    /// <summary>Table <c>draft.area</c>.</summary>
    public IQueryable<DraftArea> Areas => Set<DraftArea>();

    /// <summary>Table <c>draft.large_area</c>.</summary>
    public IQueryable<DraftLargeArea> LargeAreas => Set<DraftLargeArea>();

    /// <summary>Table <c>draft.area_tie</c>.</summary>
    public IQueryable<DraftAreaTie> AreaTies => Set<DraftAreaTie>();

    /// <summary>Always throws: this context reads only (backend standard, section 7).</summary>
    public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
        throw new InvalidOperationException("The read context never saves");

    /// <summary>Always throws: this context reads only (backend standard, section 7).</summary>
    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException("The read context never saves");

    /// <inheritdoc />
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        AtlasModel.ConfigureConventions(configurationBuilder);

    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // The same author's layer as the write context, so a query can join the layer with the draft.
        AtlasModel.ApplyAuthorsLayer(modelBuilder);
        // Draft tables: mapped for reading only; no migration creates them (loading scripts do).
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AtlasReadDbContext).Assembly,
            t => t.Namespace == typeof(Configurations.Draft.DraftArticleConfiguration).Namespace);
    }
}
