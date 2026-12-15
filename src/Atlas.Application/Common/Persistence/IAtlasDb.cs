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

    /// <summary>Descriptions of knowledge, the cards (<c>atlas.description</c>).</summary>
    DbSet<Description> Descriptions { get; }

    /// <summary>Kinds of links, the dictionary the AI's wording is matched against (<c>atlas.link_kind</c>).</summary>
    DbSet<LinkKind> LinkKinds { get; }

    /// <summary>Families of links (<c>atlas.link_family</c>).</summary>
    DbSet<LinkFamily> LinkFamilies { get; }

    /// <summary>Claims about links and descriptions (<c>atlas.claim</c>).</summary>
    DbSet<Claim> Claims { get; }

    /// <summary>Names the AI wrote and what they resolved to (<c>atlas.reconciliation</c>).</summary>
    DbSet<Reconciliation> Reconciliations { get; }

    /// <summary>Questions and their answers (<c>atlas.question</c>).</summary>
    DbSet<Question> Questions { get; }

    /// <summary>Steps of the routes that answer questions (<c>atlas.route_step</c>).</summary>
    DbSet<RouteStep> RouteSteps { get; }

    /// <summary>
/// Opened stars: one row per knowledge, written on the first entry (section 52); the trail itself lives in the session
/// (<c>atlas.visit</c>).
/// </summary>
    DbSet<Visit> Visits { get; }

    /// <summary>Used by AskNextQuestion to reload a suggestion after taking its lock.</summary>
    EntityEntry Entry(object entity);

    /// <summary>Writes the tracked changes; in a dry run the write transaction is rolled back afterwards, not committed.</summary>
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
