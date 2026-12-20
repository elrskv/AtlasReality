using System.Data;
using Atlas.Domain;
using Atlas.Application.Features.Stars;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// Reads a knowledge for <see cref="Atlas.Application.Features.Stars.GetKnowledge.Query"/> and for the arrival of a flight. The reading
/// agrees with itself (spec B003, "Чтение согласовано"): the database is read in one snapshot, and the marks of the service are read
/// before and after it; when they changed in between, the reading is repeated.
/// </summary>
internal sealed class KnowledgeReader(
    AtlasReadDbContext db,
    ICardReader cards,
    ICardMarks marks,
    IOptions<AtlasOptions> options) : IKnowledgeReader
{
    /// <summary>Ways shown before the fog (plan B001: <c>draft.first_ways(knowledge, 12)</c>).</summary>
    public const int FirstWays = 12;

    // A merge chain is followed at most this far: a cycle made by mistake in merged_into_id must not hang a request.
    private const int MaxMergeHops = 8;

    // The reading is repeated at most this many times; the third reading is taken as it is (one author, rare changes).
    private const int MaxAttempts = 3;

    /// <inheritdoc />
    public async Task<KnowledgeView?> ReadAsync(int id, CancellationToken ct)
    {
        // A merged knowledge is read as the one it went into (the trail and the sky keep that one, see IKnowledgeReader). The merge is
        // followed outside the snapshot: writing a card does not change it.
        Head? head = await FollowMergesAsync(id, ct);
        if (head is null)
        {
            return null;
        }

        for (int attempt = 1; ; attempt++)
        {
            CardMarksSnapshot before = marks.Read(head.Id);
            Snapshot snapshot = await ReadInTransactionAsync(head, ct);
            CardMarksSnapshot after = marks.Read(head.Id);
            if (after.Version == before.Version)
            {
                return Assemble(snapshot, after);
            }

            if (attempt == MaxAttempts)
            {
                // The last snapshot may not see a write that finished meanwhile: never report it as finished, the client polls again.
                return Assemble(snapshot, after.Settled(before));
            }
        }
    }

    /// <summary>The knowledge a number leads to through the merges; null when there is none.</summary>
    internal async Task<Head?> FollowMergesAsync(int id, CancellationToken ct)
    {
        // Raw SQL: LINQ cannot express recursion. The chain is walked in one query, at most MaxMergeHops merges from the start; UNION ALL
        // (not UNION) keeps a cycle walking until the limit stops it, so the result is the same knowledge the step-by-step walk gave.
        // The knowledge at the deepest step is the answer: the end of the chain, or the one the limit stopped at.
        var knowledge = await db.Set<Knowledge>()
            .FromSql($"""
                WITH RECURSIVE chain AS (
                    SELECT k.id, 0 AS hop FROM atlas.knowledge k WHERE k.id = {id}
                    UNION ALL
                    SELECT n.id, c.hop + 1
                    FROM chain c
                    JOIN atlas.knowledge m ON m.id = c.id
                    JOIN atlas.knowledge n ON n.id = m.merged_into_id
                    WHERE c.hop < {MaxMergeHops})
                SELECT k.* FROM atlas.knowledge k WHERE k.id = (SELECT id FROM chain ORDER BY hop DESC LIMIT 1)
                """)
            .Select(k => new { k.Id, k.Title, k.Kind, k.Origin })
            .SingleOrDefaultAsync(ct);

        return knowledge is null ? null : new Head(knowledge.Id, knowledge.Title, knowledge.Kind, knowledge.Origin);
    }

    /// <summary>
    /// Joins what the database holds with the marks of the service: the state of the second pass of the card and whether it is being
    /// written now.
    /// </summary>
    /// <param name="snapshot">What the database holds.</param>
    /// <param name="mark">The marks of the service, read after the snapshot.</param>
    internal KnowledgeView Assemble(Snapshot snapshot, CardMarksSnapshot mark)
    {
        CardSnapshot? card = snapshot.Card;
        if (card is null)
        {
            return snapshot.View with { CardWriting = mark.Writing, LinksWriting = mark.Proposing };
        }

        CardCheck check = CardCheckRule.Of(card.Verification, card.DescriptionId, card.WrittenByService, mark, !options.Value.ForceDry);
        var view = new CardView(card.Description, card.Verification, card.Links, check, card.Extended, card.Corrections, card.Mentions);
        return snapshot.View with { Card = view, CardWriting = mark.Writing, LinksWriting = mark.Proposing };
    }

    /// <summary>
    /// Everything the database holds about the knowledge, in the context it is given (an own snapshot, or the transaction of a writer).
    /// The generation <paramref name="exceptGeneration"/> is left out of the median of the writing time: a trial run must not count itself.
    /// </summary>
    /// <param name="head">The knowledge, merges followed.</param>
    /// <param name="exceptGeneration">A call that does not enter the median; null for none.</param>
    /// <param name="ct">Cancels the reads.</param>
    internal async Task<Snapshot> ReadCoreAsync(Head head, int? exceptGeneration, CancellationToken ct)
    {
        int id = head.Id;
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

        CardSnapshot? card = await cards.ReadAsync(db, id, ct);
        List<Way> ways = await ReadWaysAsync(id, card, ct);
        int fog = await CountFogAsync(id, ways, ct);
        double pace = await ReadPaceAsync(exceptGeneration, ct);

        var view = new KnowledgeView(
            id,
            head.Title,
            head.Origin,
            head.Kind ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(draftKind),
            // Large areas: the main one first, the second only when the draft found one.
            area is null ? [] : area.SecondArea is null ? [area.Area] : [area.Area, area.SecondArea],
            generality,
            areaNodes,
            lead,
            ways,
            fog,
            null,
            CardWriting: false,
            pace,
            LinksWriting: false);
        return new Snapshot(view, card);
    }

    // With a card the ways are exactly its links, in their order. A star without one shows the links proposed for it (spec B004), and
    // when there are none, the first-ways rule (criterion 10).
    private async Task<List<Way>> ReadWaysAsync(int id, CardSnapshot? card, CancellationToken ct)
    {
        if (card is not null)
        {
            return [.. card.Links];
        }

        List<Way> proposed = await cards.ProposedAsync(db, id, ct);
        return proposed.Count > 0 ? proposed : await FirstWaysAsync(id, ct);
    }

    // The database in one snapshot: a repeatable-read transaction on the read context, so that the pieces agree with each other.
    private async Task<Snapshot> ReadInTransactionAsync(Head head, CancellationToken ct)
    {
        await using IDbContextTransaction transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        Snapshot snapshot = await ReadCoreAsync(head, null, ct);
        await transaction.CommitAsync(ct);
        return snapshot;
    }

    // Raw SQL: draft.first_ways is a database function made by probe 018 (the first ways before a card exists); EF Core cannot call it.
    // The "Value" alias is what SqlQuery<int> reads the column by.
    private async Task<List<Way>> FirstWaysAsync(int id, CancellationToken ct)
    {
        List<int> first = await db.Database
            .SqlQuery<int>($"SELECT w.to_id AS \"Value\" FROM draft.first_ways({id}, {FirstWays}) w ORDER BY w.score DESC, w.to_id")
            .ToListAsync(ct);
        return [.. await WaysToAsync(first.Distinct().Take(FirstWays).ToList(), ct)];
    }

    // The fog is the number of candidates that are not among the ways. Raw SQL: it must count by the same rule first_ways uses
    // (articles about a thing, record_kind 0; not the Wikimedia service pages, kind 'service').
    private async Task<int> CountFogAsync(int id, List<Way> ways, CancellationToken ct)
    {
        int[] shownIds = ways.Select(w => w.To).ToArray();
        return await db.Database.SqlQuery<int>($"""
            SELECT count(*)::int AS "Value"
            FROM draft.candidate c
            JOIN draft.article t ON t.knowledge_id = c.to_id AND t.record_kind = 0
            LEFT JOIN draft.kind k ON k.knowledge_id = c.to_id
            WHERE c.from_id = {id} AND k.kind IS DISTINCT FROM 'service' AND c.to_id <> ALL({shownIds})
            """).SingleAsync(ct);
    }

    // The median of how long the last cards took, computed on every reading and kept nowhere: a stored value would grow stale and
    // would catch the rows of a trial run (ADR 0004; plan B003, "cardWritingP50Seconds").
    private async Task<double> ReadPaceAsync(int? exceptGeneration, CancellationToken ct)
    {
        List<int> milliseconds = await db.Generations
            .Where(g => g.Purpose == GenerationPurpose.Card
                && g.PromptVersion!.StartsWith(CardPace.PromptStart)
                && g.DurationMs != null
                && g.Id != exceptGeneration)
            .OrderByDescending(g => g.Id)
            .Take(CardPace.Window)
            .Select(g => g.DurationMs!.Value)
            .ToListAsync(ct);
        return CardPace.MedianSeconds(milliseconds);
    }

    /// <summary>Ways without a link for the given stars, in the given order; a star that cannot be read is skipped.</summary>
    private async Task<IEnumerable<Way>> WaysToAsync(IReadOnlyList<int> ids, CancellationToken ct)
    {
        Dictionary<int, Way> details = await cards.DetailsAsync(db, ids, ct);
        return ids.Where(details.ContainsKey).Select(i => details[i]);
    }

    /// <summary>The knowledge itself, after the merges.</summary>
    /// <param name="Id">Its number.</param>
    /// <param name="Title">The title.</param>
    /// <param name="Kind">The kind of the author's layer; null when the draft has to fill it.</param>
    /// <param name="Origin">Where it comes from.</param>
    internal sealed record Head(int Id, string Title, KnowledgeKind? Kind, KnowledgeOrigin Origin);

    /// <summary>What the database holds: the view without the marks of the service, and the card the marks apply to.</summary>
    /// <param name="View">The view with no card, <c>cardWriting</c> false.</param>
    /// <param name="Card">The card with its states not yet worked out; null when there is none.</param>
    internal sealed record Snapshot(KnowledgeView View, CardSnapshot? Card);
}
