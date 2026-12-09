using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Persistence;

/// <summary>Writes to the author's layer, schema atlas. Migrations belong to it (ADR 0003).</summary>
public sealed class AtlasDbContext(DbContextOptions<AtlasDbContext> options) : DbContext(options), IAtlasDb
{
    public DbSet<Knowledge> Knowledge => Set<Knowledge>();

    public DbSet<KnowledgeName> Names => Set<KnowledgeName>();

    public DbSet<Generation> Generations => Set<Generation>();

    public DbSet<Description> Descriptions => Set<Description>();

    public DbSet<LinkFamily> LinkFamilies => Set<LinkFamily>();

    public DbSet<LinkKind> LinkKinds => Set<LinkKind>();

    public DbSet<Link> Links => Set<Link>();

    public DbSet<Claim> Claims => Set<Claim>();

    public DbSet<Reconciliation> Reconciliations => Set<Reconciliation>();

    public DbSet<Question> Questions => Set<Question>();

    public DbSet<RouteStep> RouteSteps => Set<RouteStep>();

    public DbSet<Visit> Visits => Set<Visit>();

    public DbSet<DraftLoad> DraftLoads => Set<DraftLoad>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        AtlasModel.ConfigureConventions(configurationBuilder);

    protected override void OnModelCreating(ModelBuilder modelBuilder) => AtlasModel.ApplyAuthorsLayer(modelBuilder);
}
