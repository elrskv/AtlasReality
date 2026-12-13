using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// Reads a knowledge for <see cref="Atlas.Application.Features.Stars.GetKnowledge.Query"/> and for the arrival of a flight.
/// </summary>
internal sealed class KnowledgeReader(AtlasReadDbContext db) : IKnowledgeReader
{
    /// <summary>Ways shown before the fog (plan B001: <c>draft.first_ways(knowledge, 12)</c>).</summary>
    public const int FirstWays = 12;

    // A merge chain is followed at most this far: a cycle made by mistake in merged_into_id must not hang a request.
    private const int MaxMergeHops = 8;

    /// <inheritdoc />
    public async Task<KnowledgeView?> ReadAsync(int id, CancellationToken ct)
    {
        // A merged knowledge is read as the one it went into (the trail and the sky keep that one, see IKnowledgeReader).
        var knowledge = await db.Knowledge
            .Where(k => k.Id == id)
            .Select(k => new { k.Id, k.Title, k.Kind, k.Origin, k.MergedIntoId })
            .SingleOrDefaultAsync(ct);
        for (int hop = 0; knowledge?.MergedIntoId is { } into && hop < MaxMergeHops; hop++)
        {
            knowledge = await db.Knowledge
                .Where(k => k.Id == into)
                .Select(k => new { k.Id, k.Title, k.Kind, k.Origin, k.MergedIntoId })
                .SingleOrDefaultAsync(ct);
        }

        if (knowledge is null)
        {
            return null;
        }

        id = knowledge.Id;

        // The kind of the author's layer wins over the draft's; the draft fills the gap (section 51). The queries below are one per piece:
        // each is by key and takes a millisecond (probe 008), and a join of all of them would multiply rows.
        string? draftKind = await db.Kinds.Where(k => k.KnowledgeId == id).Select(k => k.Kind).SingleOrDefaultAsync(ct);
        string? lead = await db.Articles.Where(a => a.KnowledgeId == id).Select(a => a.Lead).SingleOrDefaultAsync(ct);
        var area = await db.Areas.Where(a => a.KnowledgeId == id).Select(a => new { a.Area, a.SecondArea }).SingleOrDefaultAsync(ct);
        // The areas of the knowledge are its first four ties (probe 020; the card shows at most four).
        List<AreaNodeView> areaNodes = await db.AreaTies
            .Where(t => t.KnowledgeId == id && t.Rank <= 4)
            .OrderBy(t => t.Rank)
            .Join(db.Knowledge, t => t.NodeId, k => k.Id, (t, k) => new AreaNodeView(k.Id, k.Title))
            .ToListAsync(ct);
        // Generality: how many articles link here. Counted from the candidates, which hold the article links of the draft.
        int generality = await db.Candidates.CountAsync(c => c.ToId == id, ct);

        CardView? card = await ReadCardAsync(id, ct);
        // With a card the ways are exactly its links, in their order; the first-ways rule is for a star without one (criterion 10).
        List<Way> ways;
        if (card is not null)
        {
            ways = [.. card.Links];
        }
        else
        {
            // Raw SQL: draft.first_ways is a database function made by probe 018 (the first ways before a card exists); EF Core cannot
            // call it. The "Value" alias is what SqlQuery<int> reads the column by.
            List<int> first = await db.Database
                .SqlQuery<int>($"SELECT w.to_id AS \"Value\" FROM draft.first_ways({id}, {FirstWays}) w ORDER BY w.score DESC, w.to_id")
                .ToListAsync(ct);
            ways = [.. await WaysToAsync(first.Distinct().Take(FirstWays).ToList(), ct)];
        }

        // The fog is the number of candidates that are not among the ways. Raw SQL: it must count by the same rule first_ways uses
        // (articles about a thing, record_kind 0; not the Wikimedia service pages, kind 'service').
        int[] shownIds = ways.Select(w => w.To).ToArray();
        int fog = await db.Database.SqlQuery<int>($"""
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
            // Large areas: the main one first, the second only when the draft found one.
            area is null ? [] : area.SecondArea is null ? [area.Area] : [area.Area, area.SecondArea],
            generality,
            areaNodes,
            lead,
            ways,
            fog,
            card,
            CardWriting: false,
            CardWritingP50Seconds: 8);
    }

    /// <summary>The current description and the live links the AI chose; null when no card was written.</summary>
    private async Task<CardView?> ReadCardAsync(int id, CancellationToken ct)
    {
        var description = await db.Descriptions
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .Select(d => new { d.Body, d.Verification })
            .FirstOrDefaultAsync(ct);
        if (description is null)
        {
            return null;
        }

        // Retired links are withdrawn, not deleted; they are not shown. Ordered by the compass: family position, then age.
        var links = await db.Links
            .Where(l => l.FromId == id && l.RetiredAt == null)
            .OrderBy(l => l.Kind!.Family!.Position)
            .ThenBy(l => l.Id)
            .Select(l => new { l.ToId, Family = l.Kind!.Family!.Code, l.Kind.Label })
            .ToListAsync(ct);
        Dictionary<int, Way> targets = await DetailsAsync([.. links.Select(l => l.ToId)], ct);
        // One way per target star: two links to the same star (different kinds) show once, the first by the order above.
        return new CardView(
            CardText.ForDisplay(description.Body),
            description.Verification,
            [.. links.DistinctBy(l => l.ToId).Select(l => targets[l.ToId] with { Family = l.Family, Label = l.Label })],
            CardCheck.None,
            Extended: false,
            [],
            []);
    }

    /// <summary>Ways without a link for the given stars, in the given order; a star that cannot be read is skipped.</summary>
    private async Task<IEnumerable<Way>> WaysToAsync(IReadOnlyList<int> ids, CancellationToken ct)
    {
        Dictionary<int, Way> details = await DetailsAsync(ids, ct);
        return ids.Where(details.ContainsKey).Select(i => details[i]);
    }

    /// <summary>Title and kind of each knowledge, as a way without a link.</summary>
    private async Task<Dictionary<int, Way>> DetailsAsync(IReadOnlyCollection<int> ids, CancellationToken ct)
    {
        var known = await db.Knowledge.Where(k => ids.Contains(k.Id)).Select(k => new { k.Id, k.Title, k.Kind }).ToListAsync(ct);
        Dictionary<int, string> draftKinds = await db.Kinds
            .Where(k => ids.Contains(k.KnowledgeId))
            .ToDictionaryAsync(k => k.KnowledgeId, k => k.Kind, ct);
        return known.ToDictionary(
            k => k.Id,
            k => new Way(
                k.Id,
                k.Title,
                k.Kind ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(draftKinds.GetValueOrDefault(k.Id)),
                null,
                null));
    }
}
