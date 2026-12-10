using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Atlas.Infrastructure.Persistence;

/// <summary>Writes to the author's layer, schema atlas. Migrations belong to it (ADR 0003).</summary>
public sealed class AtlasDbContext(DbContextOptions<AtlasDbContext> options) : DbContext(options), IAtlasDb
{
    /// <summary>Table <c>atlas.knowledge</c>.</summary>
    public DbSet<Knowledge> Knowledge => Set<Knowledge>();

    /// <summary>Table <c>atlas.name</c>.</summary>
    public DbSet<KnowledgeName> Names => Set<KnowledgeName>();

    /// <summary>Table <c>atlas.generation</c>.</summary>
    public DbSet<Generation> Generations => Set<Generation>();

    /// <summary>Table <c>atlas.description</c>.</summary>
    public DbSet<Description> Descriptions => Set<Description>();

    /// <summary>Table <c>atlas.link_family</c>.</summary>
    public DbSet<LinkFamily> LinkFamilies => Set<LinkFamily>();

    /// <summary>Table <c>atlas.link_kind</c>.</summary>
    public DbSet<LinkKind> LinkKinds => Set<LinkKind>();

    /// <summary>Table <c>atlas.link</c>.</summary>
    public DbSet<Link> Links => Set<Link>();

    /// <summary>Table <c>atlas.claim</c>.</summary>
    public DbSet<Claim> Claims => Set<Claim>();

    /// <summary>Table <c>atlas.reconciliation</c>.</summary>
    public DbSet<Reconciliation> Reconciliations => Set<Reconciliation>();

    /// <summary>Table <c>atlas.question</c>.</summary>
    public DbSet<Question> Questions => Set<Question>();

    /// <summary>Table <c>atlas.route_step</c>.</summary>
    public DbSet<RouteStep> RouteSteps => Set<RouteStep>();

    /// <summary>Table <c>atlas.visit</c>.</summary>
    public DbSet<Visit> Visits => Set<Visit>();

    /// <summary>Table <c>atlas.draft_load</c>.</summary>
    public DbSet<DraftLoad> DraftLoads => Set<DraftLoad>();

    /// <summary>
    /// Writes the tracked changes. A broken unique index or constraint (PostgreSQL 23505) comes out as <see
    /// cref="UniqueConflictException"/>
    /// with the name of the index, so a caller that expects a collision (the number of a submission) can tell it from any other failure.
    /// </summary>
    /// <param name="acceptAllChangesOnSuccess">As in EF Core.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="UniqueConflictException">A unique index or constraint was broken.</exception>
    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        try
        {
            return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } pg)
        {
            throw new UniqueConflictException(pg.ConstraintName ?? "", exception);
        }
    }

    /// <inheritdoc />
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        AtlasModel.ConfigureConventions(configurationBuilder);

    /// <inheritdoc />
    protected override void OnModelCreating(ModelBuilder modelBuilder) => AtlasModel.ApplyAuthorsLayer(modelBuilder);
}
