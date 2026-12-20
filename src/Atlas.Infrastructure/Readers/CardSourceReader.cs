using Atlas.Application.Features.Cards;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// What the request for a card needs to know about the star. Reads through the read context: what is committed. The candidates are the
/// first ways of probe 018 (the lead weighs most), a hundred at most.
/// </summary>
internal sealed class CardSourceReader(AtlasReadDbContext db) : ICardSourceReader
{
    /// <summary>How many candidates the request lists.</summary>
    public const int CandidateLimit = 100;

    /// <inheritdoc />
    public async Task<CardSource?> ReadAsync(int id, CancellationToken ct)
    {
        string? title = await db.Knowledge.Where(k => k.Id == id).Select(k => k.Title).SingleOrDefaultAsync(ct);
        if (title is null)
        {
            return null;
        }

        string? lead = await db.Articles.Where(a => a.KnowledgeId == id).Select(a => a.Lead).SingleOrDefaultAsync(ct);
        // Raw SQL: draft.first_ways is a database function (probe 018); EF Core cannot call it. The order is the order of the weight.
        List<Candidate> candidates = await db.Database.SqlQuery<Candidate>($"""
            SELECT w.to_id AS id, k.title AS title
            FROM draft.first_ways({id}, {CandidateLimit}) w
            JOIN atlas.knowledge k ON k.id = w.to_id
            ORDER BY w.score DESC, w.to_id
            """).ToListAsync(ct);
        List<LinkFamilyInfo> families = await db.LinkFamilies
            .OrderBy(f => f.Position)
            .ThenBy(f => f.Id)
            .Select(f => new LinkFamilyInfo(f.Id, f.Code, f.Label))
            .ToListAsync(ct);
        List<int> taken = await db.Links.Where(l => l.FromId == id && l.RetiredAt == null).Select(l => l.ToId).ToListAsync(ct);
        List<Candidate> proposed = await ProposedAsync(id, ct);
        string? start = string.IsNullOrWhiteSpace(lead) ? null : lead;
        return new CardSource(id, title, start, candidates, families, taken.ToHashSet(), proposed);
    }

    // The live links of the call for links, by the compass (family position, then age); a target shows once.
    private async Task<List<Candidate>> ProposedAsync(int id, CancellationToken ct)
    {
        List<Candidate> links = await db.Links
            .Where(l => l.FromId == id && l.RetiredAt == null && l.Generation!.Purpose == GenerationPurpose.Links)
            .OrderBy(l => l.Kind!.Family!.Position)
            .ThenBy(l => l.Id)
            .Select(l => new Candidate(l.ToId, l.To!.Title))
            .ToListAsync(ct);
        return [.. links.DistinctBy(c => c.Id)];
    }

    /// <inheritdoc />
    public async Task<IReadOnlySet<int>> ArticleLinksAsync(int id, IReadOnlyCollection<int> targets, CancellationToken ct)
    {
        int[] wanted = [.. targets];
        List<int> found = await db.Candidates.Where(c => c.FromId == id && wanted.Contains(c.ToId)).Select(c => c.ToId).ToListAsync(ct);
        return found.ToHashSet();
    }
}
