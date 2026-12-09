using Atlas.Domain;

namespace Atlas.Application.Common.Persistence;

/// <summary>
/// The read entrance (ADR 0002): what the query handlers use of the read context. No tracking, no saving.
/// Implemented by <c>AtlasReadDbContext</c> in Infrastructure.
/// </summary>
public interface IAtlasReadDb
{
    IQueryable<Knowledge> Knowledge { get; }

    IQueryable<Question> Questions { get; }

    IQueryable<RouteStep> RouteSteps { get; }
}
