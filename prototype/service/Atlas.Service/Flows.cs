using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace Atlas.Service;

/// <summary>
/// The two things the atlas does with the AI: answers a question with a route, and writes the card of a knowledge.
/// Each is one AI call and one transaction; "dry" rolls the transaction back and still returns what would be stored.
/// </summary>
public sealed partial class Flows(Db db, Ai ai)
{
    private static readonly HashSet<string> Epistemic = ["established", "theory", "hypothesis", "interpretation"];

    [GeneratedRegex(@"\[\[([^\]|]+)(?:\|[^\]]*)?\]\]")]
    private static partial Regex Mention();

    /// <summary>Question -> answer and route written by the AI from memory -> names reconciled with the base (section 37).</summary>
    /// <param name="questionId">A follow-up question suggested earlier; null for a new question.</param>
    public async Task<string?> Ask(string? body, int? questionId, int? parentId, bool dry, CancellationToken ct)
    {
        await using var c = await db.Open(ct);
        if (questionId is int known)
            body = await c.One<string>("select body from atlas.question where id = $1 and asked_at is null", known);
        if (string.IsNullOrWhiteSpace(body)) return null;
        body = body.Trim();
        // checked before the AI is called: a wrong parent must not cost a generation
        if (parentId is int parent && await c.One<int?>("select id from atlas.question where id = $1", parent) is null) return null;

        var answer = await ai.Run("route", Prompts.System, Prompts.Route(body), ct);
        var json = Ai.Json(answer.Text);
        List<(string Name, string Why)> steps;
        List<string> next;
        try
        {
            steps = json.GetProperty("route").EnumerateArray()
                .Select(s => (Name: Str(s, "name"), Why: Str(s, "why"))).Where(s => s.Name.Length > 0).ToList();
            next = json.TryGetProperty("next", out var n) && n.ValueKind == JsonValueKind.Array
                ? n.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.String ? x.GetString() ?? "" : "").Where(x => x.Length > 0).ToList() : [];
        }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException)
        { throw new AiException("The AI answer has no usable route: " + e.Message); }
        // a route with no steps has nothing to show in the sky and nothing to store
        if (steps.Count == 0) throw new AiException("The AI answer has an empty route");

        await using var tx = await c.BeginTransactionAsync(ct);
        var gen = await Generation(c, "route", answer, null);
        var resolved = await new Reconciler(c).ResolveAll(steps.Select(s => s.Name), []);

        int qid;
        if (questionId is int id)
        {
            qid = id;
            await c.Exec("update atlas.question set answer = $2, generation_id = $3, asked_at = now() where id = $1", qid, Str(json, "answer"), gen);
        }
        else
            qid = await c.One<int>("insert into atlas.question (body, answer, generation_id, parent_id, asked_at) values ($1, $2, $3, $4::int, now()) returning id",
                body, Str(json, "answer"), gen, parentId);

        short position = 0;
        foreach (var (name, why) in steps)
        {
            var r = resolved[name];
            var rec = await Reconciliation(c, gen, "route", r);
            await c.Exec("insert into atlas.route_step (question_id, position, knowledge_id, reconciliation_id, why) values ($1, $2, $3::int, $4, $5)",
                qid, ++position, r.KnowledgeId, rec, why);
        }
        foreach (var q in next)
            await c.Exec("insert into atlas.question (body, parent_id) values ($1, $2)", q, qid);

        var result = await Queries.Question(c, qid);
        if (dry) await tx.RollbackAsync(ct); else await tx.CommitAsync(ct);
        return result;
    }

    /// <summary>Card of a knowledge, the mixed way (section 27): candidates from the article, the AI picks and may add its own;
    /// then every name in the generated text is reconciled with the base (section 26).</summary>
    public async Task<string?> Card(int knowledgeId, bool dry, CancellationToken ct)
    {
        await using var c = await db.Open(ct);
        var head = await c.Rows(r => (Title: r.GetString(0), Lead: r.IsDBNull(1) ? null : r.GetString(1)), """
            select k.title, a.lead from atlas.knowledge k left join draft.article a on a.knowledge_id = k.id where k.id = $1
            """, knowledgeId);
        if (head.Count == 0) return null;

        // at most a hundred candidates: links from the lead section first, then by reader transitions (probe 007)
        var candidates = await c.Rows(r => (Id: r.GetInt32(0), Title: r.GetString(1)), """
            select t.knowledge_id, t.title
            from draft.candidate c join draft.article t on t.knowledge_id = c.to_id
            where c.from_id = $1 and t.record_kind in (0, 4)
            order by (c.place = 1) desc, coalesce(c.clicks, 0) desc, t.text_bytes desc limit 100
            """, knowledgeId);

        var answer = await ai.Run("card", Prompts.System, Prompts.Card(head[0].Title, head[0].Lead, candidates.Select(x => x.Title).ToList()), ct);
        var json = Ai.Json(answer.Text);
        var description = Str(json, "description");
        List<JsonElement> links;
        try { links = json.GetProperty("links").EnumerateArray().Where(l => Str(l, "to").Length > 0).ToList(); }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException)
        { throw new AiException("The AI answer has no usable links: " + e.Message); }
        var mentions = Mention().Matches(description).Select(m => m.Groups[1].Value.Trim()).Distinct().ToList();

        await using var tx = await c.BeginTransactionAsync(ct);
        var gen = await Generation(c, "card", answer, knowledgeId);

        var known = new Dictionary<string, int>();
        foreach (var x in candidates) known.TryAdd(Reconciler.Clean(x.Title), x.Id);
        var resolved = await new Reconciler(c).ResolveAll(links.Select(l => Str(l, "to")).Concat(mentions), [knowledgeId], known);

        await c.Exec("update atlas.description set is_current = false where knowledge_id = $1 and is_current", knowledgeId);
        await c.Exec("insert into atlas.description (knowledge_id, generation_id, body) values ($1, $2, $3)", knowledgeId, gen, description);
        foreach (var m in mentions)
            await Reconciliation(c, gen, "description", resolved[m]);

        // a new generation replaces the links of the previous one; they are retired, never deleted
        await c.Exec("update atlas.link set retired_at = now() where from_id = $1 and retired_at is null", knowledgeId);
        foreach (var l in links)
        {
            var r = resolved[Str(l, "to")];
            await Reconciliation(c, gen, "link", r);
            if (r.KnowledgeId is not int to || to == knowledgeId) continue;

            var family = await c.One<short?>("select id from atlas.link_family where label = $1 or code = $1", Str(l, "family").ToLowerInvariant())
                         ?? await c.One<short>("select id from atlas.link_family where code = 'kinship_dispute'");
            var kindLabel = Str(l, "kind").ToLowerInvariant() is { Length: > 0 } k ? k : "связано";
            var kind = await c.One<int>("""
                insert into atlas.link_kind (family_id, label) values ($1, $2)
                on conflict (family_id, label) do update set label = excluded.label returning id
                """, family, kindLabel);
            var inArticle = await c.One<bool>("select exists (select 1 from draft.candidate where from_id = $1 and to_id = $2)", knowledgeId, to);
            var origin = !inArticle ? "ai" : Str(l, "source").Contains("сво") ? "both" : "article";
            var link = await c.One<int?>("""
                insert into atlas.link (from_id, to_id, kind_id, origin, generation_id) values ($1, $2, $3, $4, $5)
                on conflict (from_id, to_id, kind_id) where retired_at is null do nothing returning id
                """, knowledgeId, to, kind, origin, gen);
            if (link is null) continue;
            var status = Str(l, "status").ToLowerInvariant();
            if (Str(l, "claim") is { Length: > 0 } claim)
                await c.Exec("insert into atlas.claim (link_id, body, epistemic_status, generation_id) values ($1, $2, $3::text, $4)",
                    link, claim, Epistemic.Contains(status) ? status : null, gen);
        }

        var result = await Queries.Knowledge(c, knowledgeId);
        if (dry) await tx.RollbackAsync(ct); else await tx.CommitAsync(ct);
        return result;
    }

    private Task<int> Generation(NpgsqlConnection c, string purpose, AiAnswer a, int? knowledgeId) => c.One<int>("""
        insert into atlas.generation (purpose, model, prompt_version, knowledge_id, duration_ms, raw_output)
        values ($1, $2, $3, $4::int, $5, $6::jsonb) returning id
        """, purpose, a.Model, Prompts.Version, knowledgeId, a.DurationMs, a.Raw);

    private static Task<int> Reconciliation(NpgsqlConnection c, int generation, string context, Resolved r) => c.One<int>("""
        insert into atlas.reconciliation (generation_id, context, said, outcome, knowledge_id) values ($1, $2, $3, $4, $5::int) returning id
        """, generation, context, r.Said, r.Outcome, r.KnowledgeId);

    private static string Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
}
