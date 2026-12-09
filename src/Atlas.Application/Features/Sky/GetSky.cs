using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Travel;
using Atlas.Application.Common.Endpoints;
using Atlas.Application.Common.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Sky;

/// <summary>Scenario 5: the whole sky at once (plan B001, "Небо").</summary>
public static class GetSky
{
    public sealed record Query : IQuery<SkySnapshot>;

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/sky", async Task<Ok<SkySnapshot>> (ISender sender, CancellationToken ct) => TypedResults.Ok(await sender.Send(new Query(), ct)))
            .WithName(nameof(GetSky));
    }

    internal sealed class Handler(IAtlasReadDb db, ISkyReader sky, TrailStore trail) : IQueryHandler<Query, SkySnapshot>
    {
        public async Task<SkySnapshot> Handle(Query query, CancellationToken ct)
        {
            var steps = await db.RouteSteps
                .Where(s => s.KnowledgeId != null && s.Question!.AskedAt != null)
                .OrderBy(s => s.Question!.AskedAt)
                .ThenBy(s => s.QuestionId)
                .ThenBy(s => s.Position)
                .Select(s => new { s.QuestionId, s.Question!.Body, KnowledgeId = s.KnowledgeId!.Value })
                .ToListAsync(ct);
            var constellations = steps
                .GroupBy(s => (s.QuestionId, s.Body))
                .Select(g => new ConstellationInfo(g.Key.QuestionId, g.Key.Body, [.. g.Select(s => s.KnowledgeId)]))
                .ToList();

            var stars = await sky.ReadStarsAsync(ct);

            return new SkySnapshot(
                constellations,
                stars,
                TrailStore.View(await trail.LoadAsync(ct)).StandingAt);
        }
    }
}
