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
    public Task<IReadOnlyList<Resolution>> ResolveAsync(IReadOnlyList<string> names, CancellationToken ct) =>
        ResolveAsync(names, [], ct);

    /// <inheritdoc />
    public async Task<IReadOnlyList<Resolution>> ResolveAsync(
        IReadOnlyList<string> names, IReadOnlyList<int> initialNeighbours, CancellationToken ct)
    {
        // byName: the settled resolution of each cleaned name; open: names the first look could not settle; neighbours: the knowledge
        // already settled unambiguously (and the ones given beforehand), which the open names are judged against (rule point 5).
        var byName = new Dictionary<string, Resolution>(StringComparer.Ordinal);
        var open = new List<(string Said, string Name, FirstLook Look)>();
        var neighbours = new HashSet<int>(initialNeighbours);

        // One query for all names of the route; what stays open after it asks again, in at most three queries for the whole set.
        string[] cleaned = names.Select(ReconciliationRule.Clean).Distinct(StringComparer.Ordinal).ToArray();
        Dictionary<string, string> norms = await db.Database
            .SqlQuery<NameNorm>($"SELECT s.name AS name, atlas.norm(s.name) AS norm FROM unnest({cleaned}) s(name)")
            .ToDictionaryAsync(n => n.Name, n => n.Norm, StringComparer.Ordinal, ct);
        // The names are matched in one round trip; the rule itself (ReconciliationRule) is pure and runs here on what came back.
        ILookup<string, NameMatch> matches = (await MatchesAsync(cleaned, ct)).ToLookup(m => m.Name, m => m.Match, StringComparer.Ordinal);

        foreach (string said in names)
        {
            string name = ReconciliationRule.Clean(said);
            // The same name twice resolves once, the same way (see INameReconciler).
            if (byName.ContainsKey(name) || open.Exists(o => o.Name == name))
            {
                continue;
            }

            FirstLook look = ReconciliationRule.Look([.. matches[name]]);
            if (!look.IsSettled)
            {
                open.Add((said, name, look));
                continue;
            }
            byName[name] = new Resolution(said, name, look.Outcome!.Value, look.KnowledgeId);
            if (look.KnowledgeId is { } id)
            {
                neighbours.Add(id);
            }
        }

        // Point 5: what is left is settled last, when the unambiguous neighbours of the route are known.
        foreach (Resolution settled in await SettleAsync(open, [.. neighbours], ct))
        {
            byName[settled.Name] = settled;
        }

        // A created knowledge gets its name with the same norm the schema uses, so it is found next time.
        return [.. names.Select(said =>
        {
            string name = ReconciliationRule.Clean(said);
            Resolution resolution = byName[name] with { Said = said };
            return resolution.Outcome == ReconciliationOutcome.Created ? resolution with { Norm = norms[name] } : resolution;
        })];
    }

    /// <summary>
    /// Settles the names left open by the first look, using the neighbours of the route (rule point 5). The whole set is asked at once:
    /// the meanings of the disambiguation pages, the backing of the aliases, then the scores of the options left.
    /// </summary>
    private async Task<List<Resolution>> SettleAsync(
        List<(string Said, string Name, FirstLook Look)> open, int[] near, CancellationToken ct)
    {
        var settled = new List<Resolution>();
        if (open.Count == 0)
        {
            return settled;
        }

        // Only a disambiguation page has the name: choose among its meanings; if none are found, among the pages themselves.
        int[] disambiguated = [.. Enumerable.Range(0, open.Count).Where(i => open[i].Look.Disambiguation)];
        ILookup<int, int> meanings = (await MeaningsAsync(disambiguated, open, ct)).ToLookup(m => m.Idx, m => m.KnowledgeId);
        // An option found only by a Wikidata alias stays if a neighbour links to it (section 58); the rest are dropped.
        int[] aliasOnly = [.. open.SelectMany(o => o.Look.Options).Where(o => o.AliasOnly).Select(o => o.KnowledgeId).Distinct()];
        HashSet<int> backed = aliasOnly.Length == 0 ? [] : await LinkedFromAsync(aliasOnly, near, ct);

        var choices = new List<(string Said, string Name, int[] Options)>();
        for (int i = 0; i < open.Count; i++)
        {
            (string said, string name, FirstLook look) = open[i];
            if (look.Disambiguation)
            {
                int[] found = [.. meanings[i]];
                choices.Add((said, name, found.Length == 0 ? [.. look.Options.Select(o => o.KnowledgeId)] : found));
                continue;
            }

            IReadOnlyList<NameMatch>? kept = ReconciliationRule.KeepBacked(look.Options, backed);
            if (kept is null)
            {
                settled.Add(new Resolution(said, name, ReconciliationOutcome.Created, null));
            }
            // One option and it was backed: a synonym of that knowledge, no choice to make.
            else if (look.Options.Count == 1)
            {
                settled.Add(new Resolution(said, name, ReconciliationOutcome.Synonym, kept[0].KnowledgeId));
            }
            else
            {
                choices.Add((said, name, [.. kept.Select(o => o.KnowledgeId)]));
            }
        }

        if (choices.Count == 0)
        {
            return settled;
        }

        // Scored by links with the neighbours both ways, then by the article length; ties are settled by id (ReconciliationRule.Choose).
        // A score depends on the option and the neighbours only, so the options of all names are scored together.
        var scores = (await ScoresAsync([.. choices.SelectMany(c => c.Options).Distinct()], near, ct))
            .ToDictionary(s => s.KnowledgeId);
        foreach ((string said, string name, int[] options) in choices)
        {
            int choice = ReconciliationRule.Choose(options.Select(o => scores[o]));
            settled.Add(new Resolution(said, name, ReconciliationOutcome.Ambiguous, choice));
        }

        return settled;
    }

    // Raw SQL: matching on atlas.norm over both layers, with merged knowledge replaced by the one it went into, is not LINQ.
    // The query text carries its own comment on why the lookup is per name. The names go as one array parameter.
    private async Task<IReadOnlyList<NamedMatch>> MatchesAsync(string[] names, CancellationToken ct)
    {
        return await db.Database.SqlQuery<NamedMatch>($"""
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
    }

    // Only a link from a neighbour counts: an article's own links lead to hubs ("Луна") and prove nothing.
    private async Task<HashSet<int>> LinkedFromAsync(int[] ids, int[] near, CancellationToken ct)
    {
        List<int> linked = await db.Database.SqlQuery<int>($"""
            SELECT DISTINCT to_id AS "Value" FROM draft.candidate WHERE to_id = ANY({ids}) AND from_id = ANY({near})
            """).ToListAsync(ct);
        return [.. linked];
    }

    // The meanings of the disambiguation pages, for every such name at once (named by its place in the list of open names): where its
    // pages link, and articles titled "name (...)". The pages go as two parallel arrays, a place and a page, and the prefixes likewise.
    private async Task<IReadOnlyList<IndexedKnowledge>> MeaningsAsync(
        int[] places, List<(string Said, string Name, FirstLook Look)> open, CancellationToken ct)
    {
        if (places.Length == 0)
        {
            return [];
        }

        // LIKE with a prefix "name (": the articles titled "name (...)" are the meanings of a bare name. The name is escaped so that its
        // own % or _ do not turn into wildcards.
        string[] prefixes = [.. places.Select(i => Escape(open[i].Name) + " (%")];
        int[] pagePlaces = [.. places.SelectMany(i => open[i].Look.Options.Select(_ => i))];
        int[] pages = [.. places.SelectMany(i => open[i].Look.Options.Select(o => o.KnowledgeId))];
        return await db.Database.SqlQuery<IndexedKnowledge>($"""
            WITH p AS (SELECT t.place, t.page FROM unnest({pagePlaces}, {pages}) t(place, page)),
                 -- Each prefix is normalised once. The articles (two million, no index on the normalised title) are
                 -- read in ONE parallel scan against all prefixes; a join per prefix would repeat the scan and the
                 -- normalising of every title for each name (measured on atlas_test: 5 names 22 s joined, 3.1 s
                 -- this way; one name 2.9 s as before).
                 q AS MATERIALIZED (
                     SELECT t.place, atlas.norm(t.prefix) AS nprefix FROM unnest({places}, {prefixes}) t(place, prefix)),
                 hit AS (
                     SELECT knowledge_id, title FROM draft.article
                     WHERE record_kind IN (0, 4) AND atlas.norm(title) LIKE ANY (ARRAY(SELECT nprefix FROM q)))
            SELECT p.place AS idx, c.to_id AS knowledge_id
            FROM p JOIN draft.candidate c ON c.from_id = p.page JOIN draft.article a ON a.knowledge_id = c.to_id
            WHERE a.record_kind IN (0, 4)
            UNION
            SELECT q.place, hit.knowledge_id FROM hit JOIN q ON atlas.norm(hit.title) LIKE q.nprefix
            """).ToListAsync(ct);
    }

    // Raw SQL: two counts per option (links to and from the neighbours) and the article length, the inputs of ReconciliationRule.Choose.
    private async Task<IReadOnlyList<NameScore>> ScoresAsync(int[] ids, int[] near, CancellationToken ct)
    {
        return await db.Database.SqlQuery<NameScore>($"""
            SELECT o.id AS knowledge_id,
                   ((SELECT count(*) FROM draft.candidate c WHERE c.from_id = o.id AND c.to_id = ANY({near}))
                  + (SELECT count(*) FROM draft.candidate c WHERE c.to_id = o.id AND c.from_id = ANY({near})))::int AS links,
                   coalesce(a.text_bytes, 0) AS text_bytes
            FROM unnest({ids}) o(id) LEFT JOIN draft.article a ON a.knowledge_id = o.id
            """).ToListAsync(ct);
    }

    // Escapes the characters LIKE treats specially; the backslash first, so the escapes added later are not escaped again.
    private static string Escape(string text)
    {
        return text.Replace(@"\", @"\\", StringComparison.Ordinal)
            .Replace("%", @"\%", StringComparison.Ordinal)
            .Replace("_", @"\_", StringComparison.Ordinal);
    }
}
