using Atlas.Service.Data;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Service.Domain.Reconciling;

/// <summary>
/// Reconciliation of the names of one generated text with the base (rule in <see cref="ReconciliationRule"/>). Only reads:
/// a knowledge to be created comes back without an id, and the command that writes makes it in its own transaction.
/// Names are compared by <c>atlas.norm</c> over the names of both layers.
/// </summary>
public sealed class NameReconciler(AtlasReadDbContext db)
{
    /// <returns>One resolution per name, in the order given. The same name twice resolves the same way.</returns>
    public async Task<IReadOnlyList<Resolution>> ResolveAsync(IReadOnlyList<string> names, CancellationToken ct)
    {
        var byName = new Dictionary<string, Resolution>(StringComparer.Ordinal);
        var open = new List<(string Said, string Name, FirstLook Look)>();
        var neighbours = new HashSet<int>();

        foreach (var said in names)
        {
            var name = ReconciliationRule.Clean(said);
            if (byName.ContainsKey(name) || open.Exists(o => o.Name == name))
                continue;
            var look = ReconciliationRule.Look(await MatchesAsync(name, ct));
            if (!look.IsSettled)
            {
                open.Add((said, name, look));
                continue;
            }
            byName[name] = new Resolution(said, name, look.Outcome!.Value, look.KnowledgeId);
            if (look.KnowledgeId is { } id)
                neighbours.Add(id);
        }

        // Point 5: what is left is settled last, when the unambiguous neighbours of the route are known.
        foreach (var (said, name, look) in open)
            byName[name] = await SettleAsync(said, name, look, neighbours, ct);

        foreach (var (name, created) in byName.Where(p => p.Value.Outcome == ReconciliationOutcome.Created).ToList())
            byName[name] = created with { Norm = await NormAsync(name, ct) };

        return [.. names.Select(said => byName[ReconciliationRule.Clean(said)] with { Said = said })];
    }

    // The same function the schema uses for every norm column, so the new name is found next time.
    private async Task<string> NormAsync(string name, CancellationToken ct) =>
        await db.Database.SqlQuery<string>($"SELECT atlas.norm({name}) AS \"Value\"").SingleAsync(ct);

    private async Task<Resolution> SettleAsync(string said, string name, FirstLook look, HashSet<int> neighbours, CancellationToken ct)
    {
        var near = neighbours.ToArray();
        IReadOnlyList<int> options;
        if (look.Disambiguation)
        {
            options = await MeaningsAsync(name, [.. look.Options.Select(o => o.KnowledgeId)], ct);
            if (options.Count == 0)
                options = [.. look.Options.Select(o => o.KnowledgeId)];
        }
        else
        {
            var aliasOnly = look.Options.Where(o => o.AliasOnly).Select(o => o.KnowledgeId).ToArray();
            var backed = aliasOnly.Length == 0 ? [] : await LinkedFromAsync(aliasOnly, near, ct);
            var kept = ReconciliationRule.KeepBacked(look.Options, backed);
            if (kept is null)
                return new Resolution(said, name, ReconciliationOutcome.Created, null);
            if (look.Options.Count == 1)
                return new Resolution(said, name, ReconciliationOutcome.Synonym, kept[0].KnowledgeId);
            options = [.. kept.Select(o => o.KnowledgeId)];
        }

        var choice = ReconciliationRule.Choose(await ScoresAsync([.. options], near, ct));
        return new Resolution(said, name, ReconciliationOutcome.Ambiguous, choice);
    }

    private async Task<IReadOnlyList<NameMatch>> MatchesAsync(string name, CancellationToken ct) =>
        await db.Database.SqlQuery<NameMatch>($"""
            SELECT k.id AS knowledge_id,
                   coalesce(max(a.record_kind), 0)::smallint AS record_kind,
                   atlas.norm(k.title) = atlas.norm({name}) AS is_title,
                   bool_and(n.alias) AS alias_only,
                   coalesce(max(a.text_bytes), 0) AS text_bytes
            FROM (SELECT knowledge_id, source = 3 AS alias FROM draft.name WHERE norm = atlas.norm({name})
                  UNION ALL
                  SELECT knowledge_id, false FROM atlas.name WHERE norm = atlas.norm({name})) n
            JOIN atlas.knowledge named ON named.id = n.knowledge_id
            JOIN atlas.knowledge k ON k.id = coalesce(named.merged_into_id, named.id)
            LEFT JOIN draft.article a ON a.knowledge_id = k.id
            GROUP BY k.id, k.title
            """).ToListAsync(ct);

    // Only a link from a neighbour counts: an article's own links lead to hubs ("Луна") and prove nothing.
    private async Task<HashSet<int>> LinkedFromAsync(int[] ids, int[] near, CancellationToken ct) =>
        [.. await db.Database.SqlQuery<int>($"""
            SELECT DISTINCT to_id AS "Value" FROM draft.candidate WHERE to_id = ANY({ids}) AND from_id = ANY({near})
            """).ToListAsync(ct)];

    // The meanings of a disambiguation page: where it links, and articles titled "name (...)".
    private async Task<IReadOnlyList<int>> MeaningsAsync(string name, int[] pages, CancellationToken ct)
    {
        var prefix = Escape(name) + " (%";
        return await db.Database.SqlQuery<int>($"""
            SELECT c.to_id AS "Value" FROM draft.candidate c JOIN draft.article a ON a.knowledge_id = c.to_id
            WHERE c.from_id = ANY({pages}) AND a.record_kind IN (0, 4)
            UNION
            SELECT knowledge_id FROM draft.article
            WHERE record_kind IN (0, 4) AND atlas.norm(title) LIKE atlas.norm({prefix})
            """).ToListAsync(ct);
    }

    private async Task<IReadOnlyList<NameScore>> ScoresAsync(int[] ids, int[] near, CancellationToken ct) =>
        await db.Database.SqlQuery<NameScore>($"""
            SELECT o.id AS knowledge_id,
                   ((SELECT count(*) FROM draft.candidate c WHERE c.from_id = o.id AND c.to_id = ANY({near}))
                  + (SELECT count(*) FROM draft.candidate c WHERE c.to_id = o.id AND c.from_id = ANY({near})))::int AS links,
                   coalesce(a.text_bytes, 0) AS text_bytes
            FROM unnest({ids}) o(id) LEFT JOIN draft.article a ON a.knowledge_id = o.id
            """).ToListAsync(ct);

    private static string Escape(string text) =>
        text.Replace(@"\", @"\\", StringComparison.Ordinal).Replace("%", @"\%", StringComparison.Ordinal).Replace("_", @"\_", StringComparison.Ordinal);
}
