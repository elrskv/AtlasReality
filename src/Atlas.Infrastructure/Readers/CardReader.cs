using System.Text.Json;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>Reads the current description of a knowledge with its links, mentions and what the second pass wrote (plan B003).</summary>
internal sealed class CardReader : ICardReader
{
    // A merge chain is followed at most this far, as in KnowledgeReader.
    private const int MaxMergeHops = 8;

    /// <inheritdoc />
    public async Task<CardSnapshot?> ReadAsync(AtlasReadDbContext db, int id, CancellationToken ct)
    {
        var description = await db.Descriptions
            .Where(d => d.KnowledgeId == id && d.IsCurrent)
            .OrderByDescending(d => d.Id)
            .Select(d => new
            {
                d.Id,
                d.Body,
                d.Verification,
                d.GenerationId,
                d.Generation!.Purpose,
                d.Generation.PromptVersion,
                d.Generation.RawOutput,
            })
            .FirstOrDefaultAsync(ct);
        if (description is null)
        {
            return null;
        }

        bool extended = await db.Descriptions
            .AnyAsync(d => d.KnowledgeId == id && d.Generation!.PromptVersion!.StartsWith(PromptVersions.More), ct);
        CardWords words = CardText.Read(description.Body);
        return new CardSnapshot(
            description.Id,
            words.Text,
            description.Verification,
            description.PromptVersion?.StartsWith(PromptVersions.Service, StringComparison.Ordinal) == true,
            extended,
            description.Purpose == GenerationPurpose.Verify ? CorrectionsOf(description.RawOutput) : [],
            await ReadMentionsAsync(db, description.GenerationId, words, ct),
            await ReadLinksAsync(db, db.Links, id, ct));
    }

    /// <inheritdoc />
    public async Task<Dictionary<int, Way>> DetailsAsync(AtlasReadDbContext db, IReadOnlyCollection<int> ids, CancellationToken ct)
    {
        var known = await db.Knowledge.Where(k => ids.Contains(k.Id)).Select(k => new { k.Id, k.Title, k.Kind, k.Origin }).ToListAsync(ct);
        Dictionary<int, string> draftKinds = await db.Kinds
            .Where(k => ids.Contains(k.KnowledgeId))
            .ToDictionaryAsync(k => k.KnowledgeId, k => k.Kind, ct);
        return known.ToDictionary(
            k => k.Id,
            k => new Way(
                k.Id,
                k.Title,
                k.Kind ?? SnakeCaseEnumConverter<KnowledgeKind>.TryParse(draftKinds.GetValueOrDefault(k.Id)),
                Family: null,
                Label: null,
                Claim: null,
                Status: null,
                Confirmed: k.Origin != KnowledgeOrigin.Ai));
    }

    // The "corrections" of a reply of the second pass: only the strings of the array; a reply that is not what was stored by the
    // parser (it keeps the object it accepted) gives nothing rather than a failed reading of the card.
    private static List<string> CorrectionsOf(string? rawOutput)
    {
        if (rawOutput is null)
        {
            return [];
        }

        try
        {
            using var document = JsonDocument.Parse(rawOutput);
            JsonElement root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("corrections", out JsonElement array)
                || array.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            // GetString is not null for a string element; the cleaning is the one the parser applied when the answer was read
            return VerifyCorrections.Normalise(
                array.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.String).Select(e => e.GetString()!));
        }
        catch (JsonException)
        {
            return [];
        }
    }

    // The spans of the words that name a knowledge: the marked name is looked up among the reconciliation rows of the call that wrote
    // the text (exact, after the edges are cut); a span with no row, or with a row that picked no knowledge, is not a mention.
    private static async Task<List<Mention>> ReadMentionsAsync(
        AtlasReadDbContext db, int generationId, CardWords words, CancellationToken ct)
    {
        if (words.Mentions.Count == 0)
        {
            return [];
        }

        var rows = await db.Reconciliations
            .Where(r => r.GenerationId == generationId && r.Context == ReconciliationContext.Description && r.KnowledgeId != null)
            .OrderBy(r => r.Id)
            .Select(r => new { r.Said, KnowledgeId = r.KnowledgeId!.Value })
            .ToListAsync(ct);
        // The first row of a name wins; the text names it once however often it is marked
        var byName = rows.GroupBy(r => r.Said.Trim()).ToDictionary(g => g.Key, g => g.First().KnowledgeId);
        Dictionary<int, int> final = await FollowMergesAsync(db, [.. byName.Values.Distinct()], ct);
        return
        [
            .. words.Mentions
                .Where(m => byName.ContainsKey(m.Target))
                .Select(m => new Mention(m.Start, m.Length, final[byName[m.Target]])),
        ];
    }

    // A merged knowledge is replaced by the one it went into; the answer maps each given number to the number to show.
    private static async Task<Dictionary<int, int>> FollowMergesAsync(AtlasReadDbContext db, List<int> ids, CancellationToken ct)
    {
        var final = ids.ToDictionary(i => i, i => i);
        var pending = ids.ToDictionary(i => i, i => i);
        for (int hop = 0; hop < MaxMergeHops && pending.Count > 0; hop++)
        {
            List<int> heads = [.. pending.Values.Distinct()];
            Dictionary<int, int?> merged = await db.Knowledge
                .Where(k => heads.Contains(k.Id))
                .ToDictionaryAsync(k => k.Id, k => k.MergedIntoId, ct);
            foreach ((int original, int head) in pending.ToList())
            {
                if (merged.GetValueOrDefault(head) is { } into)
                {
                    pending[original] = into;
                    final[original] = into;
                }
                else
                {
                    pending.Remove(original);
                }
            }
        }

        return final;
    }

    /// <inheritdoc />
    public Task<List<Way>> ProposedAsync(AtlasReadDbContext db, int id, CancellationToken ct) =>
        ReadLinksAsync(db, db.Links.Where(l => l.Generation!.Purpose == GenerationPurpose.Links), id, ct);

    // Retired links are withdrawn, not deleted; they are not shown. Ordered by the compass: family position, then age. One way per
    // target star: two links to the same star (different kinds) show once, the first by that order; its newest claim goes with it.
    private async Task<List<Way>> ReadLinksAsync(AtlasReadDbContext db, IQueryable<Link> source, int id, CancellationToken ct)
    {
        var links = await source
            .Where(l => l.FromId == id && l.RetiredAt == null)
            .OrderBy(l => l.Kind!.Family!.Position)
            .ThenBy(l => l.Id)
            .Select(l => new { l.Id, l.ToId, Family = l.Kind!.Family!.Code, l.Kind.Label })
            .ToListAsync(ct);
        if (links.Count == 0)
        {
            return [];
        }

        var shown = links.DistinctBy(l => l.ToId).ToList();
        Dictionary<int, Way> targets = await DetailsAsync(db, [.. shown.Select(l => l.ToId)], ct);
        Dictionary<int, (string? Body, EpistemicStatus? Status)> claims = await ReadClaimsAsync(db, [.. shown.Select(l => l.Id)], ct);
        List<Way> ways = [];
        foreach (var link in shown)
        {
            // A link without a claim gets the default pair: no claim, no status
            claims.TryGetValue(link.Id, out (string? Body, EpistemicStatus? Status) claim);
            ways.Add(targets[link.ToId] with { Family = link.Family, Label = link.Label, Claim = claim.Body, Status = claim.Status });
        }

        return ways;
    }

    // The newest claim of each link: the one with the greatest number.
    private static async Task<Dictionary<int, (string? Body, EpistemicStatus? Status)>> ReadClaimsAsync(
        AtlasReadDbContext db, List<int> linkIds, CancellationToken ct)
    {
        var rows = await db.Claims
            .Where(c => c.LinkId != null && linkIds.Contains(c.LinkId.Value))
            .Select(c => new { c.Id, LinkId = c.LinkId!.Value, c.Body, c.EpistemicStatus })
            .ToListAsync(ct);
        // MaxBy is not null: a group has at least one row
        return rows
            .GroupBy(c => c.LinkId)
            .ToDictionary(g => g.Key, g => (Body: (string?)g.MaxBy(c => c.Id)!.Body, Status: g.MaxBy(c => c.Id)!.EpistemicStatus));
    }
}
