using Atlas.Application.Features.Sky;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>Reads the stars of the sky for <c>GetSky</c>; the SQL joins the author's layer with the draft.</summary>
internal sealed class SkyReader(AtlasReadDbContext db) : ISkyReader
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<StarInfo>> ReadStarsAsync(CancellationToken ct)
    {
        // Raw SQL: stars are a union of two sources (routes of asked questions, visits) joined with the draft's kind, area and
        // generality; one statement is simpler than the pieces. The columns are aliased to StarRow members.
        List<StarRow> stars = await db.Database.SqlQuery<StarRow>($"""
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

        return [.. stars.Select(s => new StarInfo(
            s.Id,
            s.Title,
            // The author's layer first, then the draft's code; a code outside the schema's list ('service') becomes no kind.
            SnakeCaseEnumConverter<KnowledgeKind>.TryParse(s.Kind) ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(s.DraftKind),
            s.LargeArea,
            s.Generality,
            s.Visited))];
    }
}
