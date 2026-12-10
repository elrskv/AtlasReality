using Atlas.Application.Features.Travel;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// The visit row by one insert: the unique index on <c>knowledge_id</c> decides who is first (spec B001, clarification 22).
/// </summary>
internal sealed class VisitWriter(AtlasDbContext db) : IVisitWriter
{
    /// <inheritdoc />
    public async Task<bool> AddFirstAsync(int knowledgeId, int? fromId, CancellationToken ct)
    {
        // The flight "went along a link" only if a live link of the card joins the two stars; a flight along a candidate has none.
        // Typed casts: a null parameter has no type of its own. Raw SQL is not seen by the dry-run interceptor; the handler opens the
        // dry-run transaction before this call, and the statement runs in it.
        int rows = await db.Database.ExecuteSqlAsync($"""
            INSERT INTO atlas.visit (knowledge_id, from_knowledge_id, via_link_id)
            VALUES (
                {knowledgeId},
                {fromId}::integer,
                (SELECT id FROM atlas.link
                 WHERE from_id = {fromId}::integer AND to_id = {knowledgeId} AND retired_at IS NULL
                 ORDER BY id LIMIT 1))
            ON CONFLICT (knowledge_id) DO NOTHING
            """, ct);
        return rows == 1;
    }
}
