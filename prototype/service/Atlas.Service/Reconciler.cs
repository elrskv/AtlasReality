using Npgsql;

namespace Atlas.Service;

/// <summary>What a name written by the AI resolved to. Outcome values are those of atlas.reconciliation.outcome.</summary>
public sealed record Resolved(string Said, string Outcome, int? KnowledgeId);

/// <summary>
/// Reconciliation of names with the base, without the author and without a model (discussion 2, sections 37, 39).
/// PoC cut of the accepted rule (section 41): exact name in both layers; several matches or a disambiguation page -
/// the one closest to the context; nothing - a new knowledge "outside the registry" (section 28).
/// Not here yet: candidates by link text and by spelling, and the AI as the judge "same, close or new".
/// </summary>
public sealed class Reconciler(NpgsqlConnection c)
{
    private sealed record Hit(int Id, short RecordKind, bool Exact);

    public static string Clean(string said) => string.Join(' ', said.Replace('_', ' ').Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    /// <param name="names">Names as the AI wrote them.</param>
    /// <param name="context">Knowledge the names stand next to: the knowledge of the card, the other steps of the route.</param>
    /// <param name="known">Names whose knowledge is already known, by cleaned name (the candidates given to the AI).</param>
    public async Task<Dictionary<string, Resolved>> ResolveAll(IEnumerable<string> names, IEnumerable<int> context,
        IReadOnlyDictionary<string, int>? known = null)
    {
        var result = new Dictionary<string, Resolved>();
        var open = new List<(string Said, List<Hit> Options, bool Disambiguation)>();
        var near = context.ToHashSet();

        foreach (var said in names.Distinct())
        {
            var name = Clean(said);
            if (name.Length == 0) continue;
            if (known != null && known.TryGetValue(name, out var id))
            {
                result[said] = new Resolved(said, "found", id);
                near.Add(id);
                continue;
            }
            var hits = await c.Rows(r => new Hit(r.GetInt32(0), r.GetInt16(1), r.GetBoolean(2)), """
                select k.id, coalesce(a.record_kind, 0)::smallint, atlas.norm(k.title) = atlas.norm($1)
                from (select distinct knowledge_id from atlas.name_lookup where norm = atlas.norm($1)) n
                join atlas.knowledge k0 on k0.id = n.knowledge_id
                join atlas.knowledge k on k.id = coalesce(k0.merged_into_id, k0.id)
                left join draft.article a on a.knowledge_id = k.id
                """, name);

            // 0 knowledge, 4 short stub - an article about the thing; 2 list, 3 date - taken only when nothing else has the name
            var know = hits.Where(h => h.RecordKind is 0 or 4).ToList();
            if (know.Count == 0) know = hits.Where(h => h.RecordKind is 2 or 3).ToList();
            var exact = know.Where(h => h.Exact).ToList();

            if (exact.Count == 1) result[said] = new Resolved(said, "found", exact[0].Id);
            else if (know.Count == 1) result[said] = new Resolved(said, know[0].Exact ? "found" : "synonym", know[0].Id);
            else if (know.Count > 1) open.Add((said, know, false));
            else if (hits.Count > 0) open.Add((said, hits, true));
            else result[said] = new Resolved(said, "created", await Create(name));

            if (result.TryGetValue(said, out var done) && done.KnowledgeId is int k) near.Add(k);
        }

        // ambiguous names are settled last, when the unambiguous neighbours are known
        foreach (var (said, options, disambiguation) in open)
        {
            var ids = options.Select(o => o.Id).ToArray();
            if (disambiguation)
                // meanings of the name: what the disambiguation page links to, and articles titled "name (...)".
                // PoC: the second half scans the titles, about 0.1 s; the draft keeps no links of disambiguation pages
                ids = (await c.Rows(r => r.GetInt32(0), """
                    select c.to_id from draft.candidate c join draft.article a on a.knowledge_id = c.to_id
                    where c.from_id = any($1) and a.record_kind in (0, 4)
                    union
                    select a.knowledge_id from draft.article a
                    where a.record_kind in (0, 4) and atlas.norm(a.title) like atlas.norm($2) || ' (%'
                    """, ids, Clean(said))).ToArray();
            int? pick = ids.Length == 0 ? null : await c.One<int?>("""
                select o.id
                from unnest($1::int[]) o(id) left join draft.article a on a.knowledge_id = o.id
                order by (select count(*) from draft.candidate c where c.from_id = o.id and c.to_id = any($2))
                       + (select count(*) from draft.candidate c where c.to_id = o.id and c.from_id = any($2)) desc,
                         coalesce(a.text_bytes, 0) desc
                limit 1
                """, ids, near.ToArray());
            result[said] = new Resolved(said, "ambiguous", pick);
        }
        return result;
    }

    private async Task<int> Create(string name)
    {
        var id = await c.One<int>("insert into atlas.knowledge (title, origin) values ($1, 'ai') returning id", name);
        await c.Exec("insert into atlas.name (knowledge_id, name, norm, source) values ($1, $2, atlas.norm($2), 'ai')", id, name);
        return id;
    }
}
