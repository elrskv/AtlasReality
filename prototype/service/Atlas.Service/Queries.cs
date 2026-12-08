using Npgsql;

namespace Atlas.Service;

/// <summary>Read side. PostgreSQL builds the JSON, the service passes it through.</summary>
public static class Queries
{
    public static Task<string?> Health(NpgsqlConnection c) => c.One<string>("""
        select json_build_object(
          'database', current_database(),
          'questions', (select count(*) from atlas.question where asked_at is not null),
          'descriptions', (select count(*) from atlas.description where is_current),
          'links', (select count(*) from atlas.link where retired_at is null),
          'visits', (select count(*) from atlas.visit),
          'lastDraftLoad', (select max(loaded_at) from atlas.draft_load))::text
        """);

    /// <summary>Knowledge by the beginning of any of its names. PoC: a scan of the names, about 0.3 s.</summary>
    public static Task<string?> Search(NpgsqlConnection c, string q) => c.One<string>("""
        select coalesce(json_agg(x), '[]')::text from (
            select k.id, k.title, min(n.name) filter (where n.norm <> atlas.norm(k.title)) as "matchedName",
                   exists (select 1 from atlas.description d where d.knowledge_id = k.id and d.is_current) as "hasCard"
            from atlas.name_lookup n
            join atlas.knowledge k on k.id = n.knowledge_id
            left join draft.article a on a.knowledge_id = k.id
            where n.norm like replace(replace(atlas.norm($1), '%', ''), '_', ' ') || '%' and coalesce(a.record_kind, 0) in (0, 4)
            group by k.id, k.title, a.text_bytes
            order by (min(length(n.norm)) > length($1) + 3), coalesce(a.text_bytes, 0) desc
            limit 15) x
        """, q);

    public static Task<string?> Knowledge(NpgsqlConnection c, int id) => c.One<string>("""
        select json_build_object(
          'id', k.id, 'title', k.title, 'origin', k.origin, 'kind', k.kind, 'wikidataId', k.wikidata_id,
          'recordKind', a.record_kind, 'lead', a.lead,
          'description', (select json_build_object('body', d.body, 'verification', d.verification, 'createdAt', d.created_at, 'model', g.model,
                'mentions', (select coalesce(json_agg(json_build_object('said', r.said, 'knowledgeId', r.knowledge_id, 'outcome', r.outcome)), '[]')
                             from atlas.reconciliation r where r.generation_id = d.generation_id and r.context = 'description'))
              from atlas.description d join atlas.generation g on g.id = d.generation_id
              where d.knowledge_id = k.id and d.is_current),
          'links', (select coalesce(json_agg(x), '[]') from (
              select l.id, l.to_id as "toId", t.title as "toTitle", f.code as family, f.label as "familyLabel",
                     coalesce(s.label, lk.label) as kind, l.origin,
                     (select json_build_object('body', cl.body, 'epistemicStatus', cl.epistemic_status, 'verification', cl.verification)
                      from atlas.claim cl where cl.link_id = l.id order by cl.id limit 1) as claim,
                     exists (select 1 from atlas.visit v where v.knowledge_id = l.to_id) as visited,
                     exists (select 1 from atlas.description d where d.knowledge_id = l.to_id and d.is_current) as "hasCard"
              from atlas.link l
              join atlas.link_kind lk on lk.id = l.kind_id
              left join atlas.link_kind s on s.id = lk.same_as_id
              join atlas.link_family f on f.id = lk.family_id
              join atlas.knowledge t on t.id = l.to_id
              where l.from_id = k.id and l.retired_at is null
              order by l.id) x),
          'linksIn', (select coalesce(json_agg(x), '[]') from (
              select l.id, l.from_id as "fromId", t.title as "fromTitle", f.code as family, coalesce(lk.reverse_label, lk.label) as kind
              from atlas.link l
              join atlas.link_kind lk on lk.id = l.kind_id
              join atlas.link_family f on f.id = lk.family_id
              join atlas.knowledge t on t.id = l.from_id
              where l.to_id = k.id and l.retired_at is null
              order by l.id) x),
          'candidates', (select count(*) from draft.candidate c where c.from_id = k.id),
          'inbound', (select count(*) from draft.candidate c where c.to_id = k.id),
          'visits', (select count(*) from atlas.visit v where v.knowledge_id = k.id))::text
        from atlas.knowledge k left join draft.article a on a.knowledge_id = k.id
        where k.id = (select coalesce(merged_into_id, id) from atlas.knowledge where id = $1)
        """, id);

    private const string QuestionObject = """
        json_build_object(
          'id', q.id, 'body', q.body, 'answer', q.answer, 'askedAt', q.asked_at, 'parentId', q.parent_id,
          'steps', (select coalesce(json_agg(json_build_object(
                'position', s.position, 'knowledgeId', s.knowledge_id, 'title', coalesce(k.title, r.said), 'said', r.said,
                'outcome', r.outcome, 'why', s.why,
                'visited', exists (select 1 from atlas.visit v where v.knowledge_id = s.knowledge_id),
                'hasCard', exists (select 1 from atlas.description d where d.knowledge_id = s.knowledge_id and d.is_current))
              order by s.position), '[]')
              from atlas.route_step s
              join atlas.reconciliation r on r.id = s.reconciliation_id
              left join atlas.knowledge k on k.id = s.knowledge_id
              where s.question_id = q.id),
          'next', (select coalesce(json_agg(json_build_object('id', n.id, 'body', n.body, 'asked', n.asked_at is not null) order by n.id), '[]')
                   from atlas.question n where n.parent_id = q.id))
        """;

    public static Task<string?> Question(NpgsqlConnection c, int id) =>
        c.One<string>($"select {QuestionObject}::text from atlas.question q where q.id = $1", id);

    public static Task<string?> Questions(NpgsqlConnection c) => c.One<string>("""
        select coalesce(json_agg(json_build_object('id', q.id, 'body', q.body, 'askedAt', q.asked_at,
                 'steps', (select count(*) from atlas.route_step s where s.question_id = q.id)) order by q.asked_at desc), '[]')::text
        from atlas.question q where q.asked_at is not null
        """);

    /// <summary>The sky is the author's trail only: asked questions with their routes, visited knowledge, travelled paths.</summary>
    public static Task<string?> Sky(NpgsqlConnection c) => c.One<string>($"""
        select json_build_object(
          'questions', (select coalesce(json_agg({QuestionObject} order by q.asked_at), '[]') from atlas.question q where q.asked_at is not null),
          'stars', (select coalesce(json_agg(x), '[]') from (
              select k.id, k.title, k.kind, count(*) as visits, min(v.visited_at) as "firstVisitedAt",
                     (select count(*) from draft.candidate c where c.to_id = k.id) as inbound
              from atlas.visit v join atlas.knowledge k on k.id = v.knowledge_id
              group by k.id, k.title, k.kind order by min(v.visited_at)) x),
          'paths', (select coalesce(json_agg(x), '[]') from (
              select v.from_knowledge_id as "fromId", v.knowledge_id as "toId", count(*) as times
              from atlas.visit v where v.from_knowledge_id is not null
              group by 1, 2 order by min(v.visited_at)) x))::text
        """);

    /// <summary>The first arrival at a star: one row per knowledge, later flights write nothing. True when the star was opened now.</summary>
    public static async Task<bool> OpenStar(NpgsqlConnection c, int knowledgeId, int? from, int? viaLink, int? question, bool dry)
    {
        // Two flights to one star may arrive together (a double click): the lock makes the second one wait and see the row of the first.
        // It is taken by its own statement: a statement sees the data as of its start, so one statement would not see that row.
        await using var tx = await c.BeginTransactionAsync();
        await c.Exec("select pg_advisory_xact_lock(7001, $1)", knowledgeId);
        var opened = await c.One<long?>("""
            insert into atlas.visit (knowledge_id, from_knowledge_id, via_link_id, question_id)
            select $1, $2::int, $3::int, $4::int where not exists (select 1 from atlas.visit v where v.knowledge_id = $1)
            returning id
            """, knowledgeId, from, viaLink, question) is not null;
        if (dry) await tx.RollbackAsync(); else await tx.CommitAsync();
        return opened;
    }

    // ---------- data for the sky page (the shape of the seed of probe 015) ----------

    // Areas of a knowledge (probe 020): 'ar' - the names of its one or two large areas; 'an' - the area nodes it is tied to,
    // [knowledge id, title], the four strongest. Both come from the draft: draft.area, draft.area_tie (probe_areas/to_draft.sql).
    // A knowledge the traveller stands on: card, chosen links [to, family, label, origin, link id], the twelve first candidates
    // in the order of probe 018: the function draft.first_ways (link back, place of the link, reader transitions, kind of the target).
    private const string FullNode = """
        json_build_object('t', k.title, 'lead', coalesce(case when length(a.lead) > 460 then regexp_replace(left(a.lead, 460), '\s+\S*$', '') || '…' else a.lead end, ''),
          'o', (select count(*) from draft.candidate c where c.from_id = k.id),
          'i', (select count(*) from draft.candidate c where c.to_id = k.id),
          'card', (select d.body from atlas.description d where d.knowledge_id = k.id and d.is_current),
          'ai', (select coalesce(json_agg(json_build_array(l.to_id, f.code, coalesce(s.label, lk.label), l.origin, l.id) order by f.position, l.id), '[]')
                 from atlas.link l join atlas.link_kind lk on lk.id = l.kind_id left join atlas.link_kind s on s.id = lk.same_as_id
                 join atlas.link_family f on f.id = lk.family_id where l.from_id = k.id and l.retired_at is null),
          'c', (select coalesce(json_agg(w.to_id order by w.score desc, w.to_id), '[]') from draft.first_ways(k.id, 12) w),
          'ar', (select coalesce(json_agg(la.name order by x.ord), '[]') from draft.area ar
                 cross join lateral (values (ar.area, 1), (ar.second_area, 2)) x(code, ord) join draft.large_area la on la.code = x.code
                 where ar.knowledge_id = k.id),
          'an', (select coalesce(json_agg(json_build_array(t.node_id, nk.title) order by t.rank), '[]')
                 from draft.area_tie t join atlas.knowledge nk on nk.id = t.node_id where t.knowledge_id = k.id and t.rank <= 4))
        """;

    // A knowledge seen from a neighbour: enough to draw and name the star; the rest is fetched on arrival.
    private const string LiteNode = """
        json_build_object('t', k.title, 'lead', coalesce(left(a.lead, 300), ''), 'o', 0,
          'i', (select count(*) from draft.candidate c where c.to_id = k.id),
          'card', null, 'ai', '[]'::json, 'c', '[]'::json, 'lite', 1,
          'ar', (select coalesce(json_agg(la.name order by x.ord), '[]') from draft.area ar
                 cross join lateral (values (ar.area, 1), (ar.second_area, 2)) x(code, ord) join draft.large_area la on la.code = x.code
                 where ar.knowledge_id = k.id))
        """;

    // full nodes for the "core" ids, lite nodes for everything they point to
    private const string NodesFromCore = $"""
        full_nodes as materialized (
            select k.id, {FullNode} as node
            from core join atlas.knowledge k on k.id = core.id left join draft.article a on a.knowledge_id = k.id),
        near as (
            select distinct x.id from (
                select (l ->> 0)::int as id from full_nodes, json_array_elements(node -> 'ai') l
                union all
                select (c #>> '{"{}"}')::int from full_nodes, json_array_elements(node -> 'c') c
                union all
                select (n ->> 0)::int from full_nodes, json_array_elements(node -> 'an') n) x
            where x.id not in (select id from core)),
        nodes as (
            select id, node from full_nodes
            union all
            select k.id, {LiteNode} from near join atlas.knowledge k on k.id = near.id left join draft.article a on a.knowledge_id = k.id)
        """;

    /// <summary>Everything the sky needs at start: asked questions, their stars, the trail.</summary>
    public static Task<string?> Seed(NpgsqlConnection c) => c.One<string>($"""
        with core as (
            select s.knowledge_id as id from atlas.route_step s join atlas.question q on q.id = s.question_id
            where q.asked_at is not null and s.knowledge_id is not null
            union
            select knowledge_id from atlas.visit),
        {NodesFromCore}
        select json_build_object(
          'questions', (select coalesce(json_agg(json_build_object('id', q.id, 'body', q.body, 'answer', q.answer,
                'steps', (select coalesce(json_agg(json_build_object('id', s.knowledge_id, 'why', s.why) order by s.position), '[]')
                          from atlas.route_step s where s.question_id = q.id and s.knowledge_id is not null),
                'next', (select coalesce(json_agg(json_build_object('id', n.id, 'body', n.body) order by n.id), '[]')
                         from atlas.question n where n.parent_id = q.id and n.asked_at is null)) order by q.asked_at, q.id), '[]')
              from atlas.question q where q.asked_at is not null),
          'nodes', (select coalesce(json_object_agg(id, node), '{"{}"}') from nodes),
          'visited', (select coalesce(json_agg(distinct knowledge_id), '[]') from atlas.visit),
          'extra', (select coalesce(json_agg(json_build_object('a', e.a, 'b', e.b, 'f', e.f) order by e.at), '[]') from (
              select distinct on (v.knowledge_id) v.knowledge_id as b, v.from_knowledge_id as a, v.visited_at as at,
                     (select f.code from atlas.link l join atlas.link_kind lk on lk.id = l.kind_id join atlas.link_family f on f.id = lk.family_id
                      where l.from_id = v.from_knowledge_id and l.to_id = v.knowledge_id order by l.retired_at nulls first, l.id limit 1) as f
              from atlas.visit v
              where v.from_knowledge_id is not null and v.from_knowledge_id <> v.knowledge_id
                and not exists (select 1 from atlas.route_step s join atlas.question q on q.id = s.question_id
                                where s.knowledge_id = v.knowledge_id and q.asked_at is not null)
              order by v.knowledge_id, v.visited_at) e))::text
        """);

    /// <summary>One knowledge in full with its neighbours in brief: fetched when the traveller arrives.</summary>
    public static Task<string?> SeedNode(NpgsqlConnection c, int id) => c.One<string>($"""
        with core as (select coalesce(merged_into_id, id) as id from atlas.knowledge where id = $1),
        {NodesFromCore}
        select case when exists (select 1 from core)
               then json_build_object('id', (select id from core), 'nodes', (select json_object_agg(id, node) from nodes))::text end
        """, id);
}
