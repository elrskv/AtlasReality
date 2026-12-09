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
    /// <summary>Knowledge registry of the author's layer (<c>atlas.knowledge</c>).</summary>
    DbSet<Knowledge> Knowledge { get; }

    /// <summary>Names Wikipedia does not have (<c>atlas.name</c>).</summary>
    DbSet<KnowledgeName> Names { get; }

    /// <summary>Log of AI calls (<c>atlas.generation</c>).</summary>
    DbSet<Generation> Generations { get; }

    /// <summary>Links the AI chose (<c>atlas.link</c>).</summary>
    DbSet<Link> Links { get; }

    /// <summary>Names the AI wrote and what they resolved to (<c>atlas.reconciliation</c>).</summary>
    DbSet<Reconciliation> Reconciliations { get; }

    /// <summary>Questions and their answers (<c>atlas.question</c>).</summary>
    DbSet<Question> Questions { get; }

    /// <summary>Steps of the routes that answer questions (<c>atlas.route_step</c>).</summary>
    DbSet<RouteStep> RouteSteps { get; }

    /// <summary>The author's trail (<c>atlas.visit</c>).</summary>
    DbSet<Visit> Visits { get; }

    /// <summary>Change-tracker entry of a tracked entity; handlers use it to reach state that has no property on the entity.</summary>
    EntityEntry Entry(object entity);

    /// <summary>Writes the tracked changes; in a dry run the write transaction is rolled back afterwards, not committed.</summary>
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
