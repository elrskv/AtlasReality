using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions;

/// <inheritdoc />
internal sealed class NameSettling(IAtlasDb db) : INameSettling
{
    /// <inheritdoc />
    public async Task<NamesSettled> LockNewAsync(IWriteTransaction transaction, IReadOnlyList<Resolution> resolutions, CancellationToken ct)
    {
        // The normal forms of the names this request is about to create, once each.
        string[] norms = [.. resolutions
            .Where(r => r.Outcome == ReconciliationOutcome.Created)
            .Select(r => r.Norm!)
            .Distinct(StringComparer.Ordinal)];
        if (norms.Length == 0)
        {
            return new NamesSettled(resolutions, new Dictionary<int, string>());
        }

        // All at once and in ascending order: texts with the names "A, B" and "B, A" then never wait for each other in a circle.
        await transaction.LockAllAsync(NameLockKeys.Kind, NameLockKeys.Of(norms), ct);

        // Under the locks, on the same connection: whatever another request has committed with these names is visible now. When
        // several knowledge rows have the name the smaller number wins, as in the reconciliation rule (clarification 22).
        Dictionary<string, int> made = await db.Names
            .AsNoTracking()
            .Where(n => norms.Contains(n.Norm))
            .GroupBy(n => n.Norm)
            .Select(g => new { Norm = g.Key, KnowledgeId = g.Min(n => n.Knowledge!.MergedIntoId ?? n.KnowledgeId) })
            .ToDictionaryAsync(n => n.Norm, n => n.KnowledgeId, StringComparer.Ordinal, ct);
        if (made.Count == 0)
        {
            return new NamesSettled(resolutions, new Dictionary<int, string>());
        }

        int[] ids = [.. made.Values.Distinct()];
        Dictionary<int, string> titles = await db.Knowledge
            .AsNoTracking()
            .Where(k => ids.Contains(k.Id))
            .ToDictionaryAsync(k => k.Id, k => k.Title, ct);
        Resolution[] settled =
        [
            .. resolutions.Select(r => r is { Outcome: ReconciliationOutcome.Created } && made.TryGetValue(r.Norm!, out int id)
                ? r with { Outcome = ReconciliationOutcome.Found, KnowledgeId = id, Norm = null }
                : r),
        ];
        return new NamesSettled(settled, titles);
    }

    /// <inheritdoc />
    public IReadOnlyList<Knowledge?> Materialize(IReadOnlyList<Resolution> resolutions)
    {
        // The same unknown name twice is one new knowledge, not two - and two spellings that differ only in case or punctuation are
        // the same name: they are grouped by the normal form, not by the way they are written (clarification 24).
        var created = new Dictionary<string, Knowledge>(StringComparer.Ordinal);
        var result = new List<Knowledge?>(resolutions.Count);
        foreach (Resolution resolution in resolutions)
        {
            // fresh stays null for an existing knowledge.
            Knowledge? fresh = null;
            if (resolution.Outcome == ReconciliationOutcome.Created && !created.TryGetValue(resolution.Norm!, out fresh))
            {
                // Outside the registry: no article, no kind (section 28).
                fresh = new Knowledge { Title = resolution.Name, Origin = KnowledgeOrigin.Ai };
                db.Knowledge.Add(fresh);
                db.Names.Add(
                    new KnowledgeName { Knowledge = fresh, Name = resolution.Name, Norm = resolution.Norm!, Source = NameSource.Ai });
                created[resolution.Norm!] = fresh;
            }

            result.Add(fresh);
        }

        return result;
    }
}
