using Atlas.Application.Features.Questions;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// Reconciliation of the names of one generated text with the base (rule in <see cref="ReconciliationRule"/>). Only reads:
/// a knowledge to be created comes back without an id, and the command that writes makes it in its own transaction.
/// Names are compared by <c>atlas.norm</c> over the names of both layers.
/// </summary>
internal sealed class NameReconciler(AtlasReadDbContext db) : INameReconciler
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<Resolution>> ResolveAsync(IReadOnlyList<string> names, CancellationToken ct)
    {
        var byName = new Dictionary<string, Resolution>(StringComparer.Ordinal);
        var open = new List<(string Said, string Name, FirstLook Look)>();
        var neighbours = new HashSet<int>();

        // One query for all names of the route; only what stays open after it asks again, one name at a time (at most ten).
        var cleaned = names.Select(ReconciliationRule.Clean).Distinct(StringComparer.Ordinal).ToArray();
        var norms = await db.Database
            .SqlQuery<NameNorm>($"SELECT s.name AS name, atlas.norm(s.name) AS norm FROM unnest({cleaned}) s(name)")
            .ToDictionaryAsync(n => n.Name, n => n.Norm, StringComparer.Ordinal, ct);
        var matches = (await MatchesAsync(cleaned, ct)).ToLookup(m => m.Name, m => m.Match, StringComparer.Ordinal);

        foreach (var said in names)
        {
            var name = ReconciliationRule.Clean(said);
            if (byName.ContainsKey(name) || open.Exists(o => o.Name == name))
                continue;
            var look = ReconciliationRule.Look([.. matches[name]]);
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

        // A created knowledge gets its name with the same norm the schema uses, so it is found next time.
        return [.. names.Select(said =>
        {
            var name = ReconciliationRule.Clean(said);
            var resolution = byName[name] with { Said = said };
            return resolution.Outcome == ReconciliationOutcome.Created ? resolution with { Norm = norms[name] } : resolution;
        })];
    }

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

    private async Task<IReadOnlyList<NamedMatch>> MatchesAsync(string[] names, CancellationToken ct) =>
        await db.Database.SqlQuery<NamedMatch>($"""
            WITH said AS (SELECT s.name, atlas.norm(s.name) AS norm FROM unnest({names}) s(name))
            SELECT said.name AS name, m.knowledge_id, m.record_kind, m.is_title, m.alias_only, m.text_bytes
            FROM said
            -- Per name, so every lookup goes by index: a join over all names at once reads every knowledge (0.5 s).
            CROSS JOIN LATERAL (
                SELECT k.id AS knowledge_id,
                       coalesce(max(a.record_kind), 0)::smallint AS record_kind,
                       atlas.norm(k.title) = said.norm AS is_title,
                       bool_and(n.alias) AS alias_only,
                       coalesce(max(a.text_bytes), 0) AS text_bytes
                FROM (SELECT knowledge_id, source = 3 AS alias FROM draft.name WHERE norm = said.norm
                      UNION ALL
                      SELECT knowledge_id, false FROM atlas.name WHERE norm = said.norm) n
                JOIN atlas.knowledge named ON named.id = n.knowledge_id
                JOIN atlas.knowledge k ON k.id = coalesce(named.merged_into_id, named.id)
                LEFT JOIN draft.article a ON a.knowledge_id = k.id
                GROUP BY k.id, k.title) m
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
