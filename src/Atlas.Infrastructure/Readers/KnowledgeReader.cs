using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>Reads a knowledge for <see cref="Atlas.Application.Features.Stars.GetKnowledge.Query"/> and for the arrival of a flight.</summary>
internal sealed class KnowledgeReader(AtlasReadDbContext db) : IKnowledgeReader
{
    /// <summary>Ways shown before the fog (plan B001: <c>draft.first_ways(knowledge, 12)</c>).</summary>
    public const int FirstWays = 12;

    private const int MaxMergeHops = 8;

    /// <inheritdoc />
    public async Task<KnowledgeView?> ReadAsync(int id, CancellationToken ct)
    {
        var knowledge = await db.Knowledge.Where(k => k.Id == id).Select(k => new { k.Id, k.Title, k.Kind, k.Origin, k.MergedIntoId }).SingleOrDefaultAsync(ct);
        for (var hop = 0; knowledge?.MergedIntoId is { } into && hop < MaxMergeHops; hop++)
            knowledge = await db.Knowledge.Where(k => k.Id == into).Select(k => new { k.Id, k.Title, k.Kind, k.Origin, k.MergedIntoId }).SingleOrDefaultAsync(ct);
        if (knowledge is null)
            return null;
        id = knowledge.Id;

        var draftKind = await db.Kinds.Where(k => k.KnowledgeId == id).Select(k => k.Kind).SingleOrDefaultAsync(ct);
        var lead = await db.Articles.Where(a => a.KnowledgeId == id).Select(a => a.Lead).SingleOrDefaultAsync(ct);
        var area = await db.Areas.Where(a => a.KnowledgeId == id).Select(a => new { a.Area, a.SecondArea }).SingleOrDefaultAsync(ct);
        var areaNodes = await db.AreaTies
            .Where(t => t.KnowledgeId == id && t.Rank <= 4)
            .OrderBy(t => t.Rank)
            .Join(db.Knowledge, t => t.NodeId, k => k.Id, (t, k) => new AreaNodeView(k.Id, k.Title))
            .ToListAsync(ct);
        var generality = await db.Candidates.CountAsync(c => c.ToId == id, ct);

        var card = await ReadCardAsync(id, ct);
        var shown = card?.Links.Select(l => l.To).ToHashSet() ?? [];
        var first = await db.Database
            .SqlQuery<int>($"SELECT w.to_id AS \"Value\" FROM draft.first_ways({id}, {FirstWays}) w ORDER BY w.score DESC, w.to_id")
            .ToListAsync(ct);
        var candidates = first.Where(shown.Add).Take(Math.Max(0, FirstWays - (card?.Links.Count ?? 0))).ToList();
        var ways = (card?.Links ?? []).Concat(await WaysToAsync(candidates, ct)).ToList();

        // The rest of the candidates first_ways chooses from: articles about a thing, not Wikimedia pages.
        var shownIds = ways.Select(w => w.To).ToArray();
        var fog = await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value"
            FROM draft.candidate c
            JOIN draft.article t ON t.knowledge_id = c.to_id AND t.record_kind = 0
            LEFT JOIN draft.kind k ON k.knowledge_id = c.to_id
            WHERE c.from_id = {id} AND k.kind IS DISTINCT FROM 'service' AND c.to_id <> ALL({shownIds})
            """).SingleAsync(ct);

        return new KnowledgeView(
            id,
            knowledge.Title,
            knowledge.Origin,
            knowledge.Kind ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(draftKind),
            area is null ? [] : area.SecondArea is null ? [area.Area] : [area.Area, area.SecondArea],
            generality,
            areaNodes,
            lead,
            ways,
            fog,
            card);
    }

    private async Task<CardView?> ReadCardAsync(int id, CancellationToken ct)
    {
        var description = await db.Descriptions
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .Select(d => new { d.Body, d.Verification })
            .FirstOrDefaultAsync(ct);
        if (description is null)
            return null;

        var links = await db.Links
            .Where(l => l.FromId == id && l.RetiredAt == null)
            .OrderBy(l => l.Kind!.Family!.Position)
            .ThenBy(l => l.Id)
            .Select(l => new { l.ToId, Family = l.Kind!.Family!.Code, l.Kind.Label })
            .ToListAsync(ct);
        var targets = await DetailsAsync([.. links.Select(l => l.ToId)], ct);
        return new CardView(description.Body, description.Verification, [.. links.DistinctBy(l => l.ToId).Select(l => targets[l.ToId] with { Family = l.Family, Label = l.Label })]);
    }

    private async Task<IEnumerable<Way>> WaysToAsync(IReadOnlyList<int> ids, CancellationToken ct)
    {
        var details = await DetailsAsync(ids, ct);
        return ids.Where(details.ContainsKey).Select(i => details[i]);
    }

    /// <summary>Title and kind of each knowledge, as a way without a link.</summary>
    private async Task<Dictionary<int, Way>> DetailsAsync(IReadOnlyCollection<int> ids, CancellationToken ct)
    {
        var known = await db.Knowledge.Where(k => ids.Contains(k.Id)).Select(k => new { k.Id, k.Title, k.Kind }).ToListAsync(ct);
        var draftKinds = await db.Kinds.Where(k => ids.Contains(k.KnowledgeId)).ToDictionaryAsync(k => k.KnowledgeId, k => k.Kind, ct);
        return known.ToDictionary(
            k => k.Id,
            k => new Way(k.Id, k.Title, k.Kind ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(draftKinds.GetValueOrDefault(k.Id)), null, null));
    }
}
