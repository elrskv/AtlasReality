using Atlas.Service.Data;
using Atlas.Service.Domain.Codes;
using Atlas.Service.Features.Travel;
using Atlas.Service.Platform.Endpoints;
using Atlas.Service.Platform.Messaging;
using MediatR;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Service.Features.Sky;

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

    internal sealed class Handler(AtlasReadDbContext db, TrailStore trail) : IQueryHandler<Query, SkySnapshot>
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

            var stars = await db.Database.SqlQuery<StarRow>($"""
                WITH star AS (
                    SELECT s.knowledge_id AS id FROM atlas.route_step s JOIN atlas.question q ON q.id = s.question_id
                    WHERE s.knowledge_id IS NOT NULL AND q.asked_at IS NOT NULL
                    UNION
                    SELECT knowledge_id FROM atlas.visit)
                SELECT k.id AS id, k.title AS title, k.kind AS kind, dk.kind AS draft_kind, a.area AS large_area,
                       (SELECT count(*)::int FROM draft.candidate c WHERE c.to_id = k.id) AS generality,
                       EXISTS (SELECT 1 FROM atlas.visit v WHERE v.knowledge_id = k.id) AS visited
                FROM star JOIN atlas.knowledge k ON k.id = star.id
                LEFT JOIN draft.kind dk ON dk.knowledge_id = k.id
                LEFT JOIN draft.area a ON a.knowledge_id = k.id
                ORDER BY k.id
                """).ToListAsync(ct);

            return new SkySnapshot(
                constellations,
                [.. stars.Select(s => new StarInfo(
                    s.Id,
                    s.Title,
                    SnakeCaseEnumConverter<KnowledgeKind>.TryParse(s.Kind) ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(s.DraftKind),
                    s.LargeArea,
                    s.Generality,
                    s.Visited))],
                TrailStore.View(await trail.LoadAsync(ct)).StandingAt);
        }
    }
}
