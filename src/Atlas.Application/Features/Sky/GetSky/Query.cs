using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Travel;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Sky.GetSky;

/// <summary>Scenario 5: the whole sky at once (plan B001, "Небо"). No parameters.</summary>
public sealed record Query : IQuery<SkySnapshot>;

/// <summary>
/// Handler of <see cref="Query"/>: constellations from the read context, stars from <see cref="ISkyReader"/>, position from the session
/// trail.
/// </summary>
internal sealed class Handler(IAtlasReadDb db, ISkyReader sky, ITrailStore trail) : IQueryHandler<Query, SkySnapshot>
{
    /// <summary>Builds the snapshot of the sky.</summary>
    /// <param name="query">No parameters.</param>
    /// <param name="ct">Cancels the reads.</param>
    public async Task<SkySnapshot> Handle(Query query, CancellationToken ct)
    {
        // One flat query for all routes, grouped below: a step without a knowledge (an unresolved name) is not a star and is left out.
        var steps = await db.RouteSteps
            .Where(s => s.KnowledgeId != null && s.Question!.AskedAt != null)
            .OrderBy(s => s.Question!.AskedAt)
            .ThenBy(s => s.QuestionId)
            .ThenBy(s => s.Position)
            .Select(s => new { s.QuestionId, s.Question!.Body, KnowledgeId = s.KnowledgeId!.Value })
            .ToListAsync(ct);
        // The order of the query (time, question, position) survives GroupBy, so constellations come oldest first and their steps in route
        // order.
        var constellations = steps
            .GroupBy(s => (s.QuestionId, s.Body))
            .Select(g => new ConstellationInfo(g.Key.QuestionId, g.Key.Body, [.. g.Select(s => s.KnowledgeId)]))
            .ToList();

        IReadOnlyList<StarInfo> stars = await sky.ReadStarsAsync(ct);

        return new SkySnapshot(
            constellations,
            stars,
            TrailView.Of(await trail.LoadAsync(ct)).StandingAt);
    }
}
