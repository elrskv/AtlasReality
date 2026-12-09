using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Atlas.Application.Common.Persistence;

/// <summary>
/// The write entrance to the author's layer, schema atlas (ADR 0002): what the command handlers use of the write context.
/// Implemented by <c>AtlasDbContext</c> in Infrastructure. A LINQ query over a <c>DbSet</c> stays in the handler.
/// </summary>
public interface IAtlasDb
{
    DbSet<Knowledge> Knowledge { get; }

    DbSet<KnowledgeName> Names { get; }

    DbSet<Generation> Generations { get; }

    DbSet<Link> Links { get; }

    DbSet<Reconciliation> Reconciliations { get; }

    DbSet<Question> Questions { get; }

    DbSet<RouteStep> RouteSteps { get; }

    DbSet<Visit> Visits { get; }

    EntityEntry Entry(object entity);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
