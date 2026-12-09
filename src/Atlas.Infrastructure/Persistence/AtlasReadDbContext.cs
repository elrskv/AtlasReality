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
    public IQueryable<Knowledge> Knowledge => Set<Knowledge>();

    public IQueryable<KnowledgeName> Names => Set<KnowledgeName>();

    public IQueryable<Description> Descriptions => Set<Description>();

    public IQueryable<LinkFamily> LinkFamilies => Set<LinkFamily>();

    public IQueryable<LinkKind> LinkKinds => Set<LinkKind>();

    public IQueryable<Link> Links => Set<Link>();

    public IQueryable<Claim> Claims => Set<Claim>();

    public IQueryable<Question> Questions => Set<Question>();

    public IQueryable<RouteStep> RouteSteps => Set<RouteStep>();

    public IQueryable<Reconciliation> Reconciliations => Set<Reconciliation>();

    public IQueryable<Visit> Visits => Set<Visit>();

    public IQueryable<NameLookup> NameLookup => Set<NameLookup>();

    public IQueryable<DraftArticle> Articles => Set<DraftArticle>();

    public IQueryable<DraftName> DraftNames => Set<DraftName>();

    public IQueryable<DraftCandidate> Candidates => Set<DraftCandidate>();

    public IQueryable<DraftKind> Kinds => Set<DraftKind>();

    public IQueryable<DraftArea> Areas => Set<DraftArea>();

    public IQueryable<DraftLargeArea> LargeAreas => Set<DraftLargeArea>();

    public IQueryable<DraftAreaTie> AreaTies => Set<DraftAreaTie>();

    public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
        throw new InvalidOperationException("The read context never saves");

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException("The read context never saves");

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        AtlasModel.ConfigureConventions(configurationBuilder);

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        AtlasModel.ApplyAuthorsLayer(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AtlasReadDbContext).Assembly,
            t => t.Namespace == typeof(Configurations.Draft.DraftArticleConfiguration).Namespace);
    }
}
