using Atlas.Domain;

namespace Atlas.Application.Common.Persistence;

/// <summary>
/// The read entrance (ADR 0002): what the query handlers use of the read context. No tracking, no saving.
/// Implemented by <c>AtlasReadDbContext</c> in Infrastructure.
/// </summary>
public interface IAtlasReadDb
{
    /// <summary>Knowledge registry (<c>atlas.knowledge</c>), not tracked.</summary>
    IQueryable<Knowledge> Knowledge { get; }

    /// <summary>Questions and answers (<c>atlas.question</c>), not tracked.</summary>
    IQueryable<Question> Questions { get; }

    /// <summary>Route steps (<c>atlas.route_step</c>), not tracked.</summary>
    IQueryable<RouteStep> RouteSteps { get; }
}
