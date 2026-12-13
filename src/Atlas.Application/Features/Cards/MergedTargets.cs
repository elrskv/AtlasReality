using Atlas.Application.Common.Persistence;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Cards;

/// <summary>The targets of the links of a card, followed through the merges the way the reading of a knowledge follows them.</summary>
internal static class MergedTargets
{
    /// <summary>The longest chain of merges that is followed (the reading of a knowledge has the same bound).</summary>
    private const int MaxMergeHops = 8;

    /// <summary>
    /// Replaces each target that was merged by the knowledge it went into, hop by hop up to the bound; a new name (no number) stays.
    /// </summary>
    /// <param name="db">The write entrance; the merges are read as they are committed.</param>
    /// <param name="targets">What the names of the links resolved to.</param>
    /// <param name="ct">Cancels the reads.</param>
    public static async Task<Resolution[]> FinalAsync(IAtlasDb db, Resolution[] targets, CancellationToken ct)
    {
        int?[] final = await FollowAsync(db, [.. targets.Select(t => t.KnowledgeId)], ct);
        return [.. targets.Select((t, i) => final[i] == t.KnowledgeId ? t : t with { KnowledgeId = final[i] })];
    }

    /// <summary>The knowledge each number went into, hop by hop up to the bound; a number that was not merged is its own.</summary>
    /// <param name="db">The write entrance; the merges are read as they are committed.</param>
    /// <param name="ids">The numbers of the targets of links that are held.</param>
    /// <param name="ct">Cancels the reads.</param>
    public static async Task<int[]> FinalIdsAsync(IAtlasDb db, int[] ids, CancellationToken ct)
    {
        int?[] final = await FollowAsync(db, [.. ids.Select(i => (int?)i)], ct);
        return [.. final.Select(f => f!.Value)];
    }

    private static async Task<int?[]> FollowAsync(IAtlasDb db, int?[] start, CancellationToken ct)
    {
        int?[] final = start;
        for (int hop = 0; hop < MaxMergeHops; hop++)
        {
            int[] heads = [.. final.OfType<int>().Distinct()];
            Dictionary<int, int> merged = await db.Knowledge
                .AsNoTracking()
                .Where(k => heads.Contains(k.Id) && k.MergedIntoId != null)
                .ToDictionaryAsync(k => k.Id, k => k.MergedIntoId!.Value, ct);
            if (merged.Count == 0)
            {
                break;
            }

            for (int i = 0; i < final.Length; i++)
            {
                if (final[i] is { } head && merged.TryGetValue(head, out int into))
                {
                    final[i] = into;
                }
            }
        }

        return final;
    }
}
