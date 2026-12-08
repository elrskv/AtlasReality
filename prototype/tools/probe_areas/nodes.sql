-- Probe 020, step 5: the second level - areas as knowledge items ("area nodes"); then way F and the area of every article.
--   area node  a concept article that Wikidata itself uses as an area (field of work, studied by, field of occupation, sport, genre:
--              3+ uses in sum) or that is an instance of a discipline-like class (academic discipline, branch of science, ...)
--              Its large area is the area of the articles that use it ("Mathematics" is the field of work of mathematicians,
--              so it is math) when 3+ of them have an area: the classes of a discipline say nothing about its area.
--   F          W plus one step over "field" statements: field of work, studied by, part of, facet of, main subject, genre, sport
--   g          the area of every article for the other ways: F, and for an area node the area of its users
-- Reads probe_areas (apply.sql, fields.sql), probe_wd, draft; writes probe_areas.node, f_vote, f, g. One-off code.

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;

drop table if exists probe_areas.node, probe_areas.f_vote, probe_areas.f, probe_areas.g;
create unlogged table probe_areas.node as
with used as (select knowledge_id, sum(uses) as uses from probe_areas.field where prop in (101, 2579, 425, 641, 136) group by 1 having sum(uses) >= 3),
disc as (select distinct a.knowledge_id from probe_wd.claim c join probe_wd.c_art a on a.item = c.item
         where c.prop = 31 and c.value in (11862829, 2465832, 2267705, 336, 4671286, 1047113, 1936384, 31629, 188451, 223393, 201658, 483394))
select t.knowledge_id, t.title, coalesce(u.uses, 0) as uses, d.knowledge_id is not null as discipline, f.a1 as area  -- area: by the classes of the node itself
from draft.article t join draft.kind k on k.knowledge_id = t.knowledge_id and k.kind in ('concept', 'overview')
left join used u on u.knowledge_id = t.knowledge_id left join disc d on d.knowledge_id = t.knowledge_id
left join probe_areas.w f on f.knowledge_id = t.knowledge_id
where t.record_kind = 0 and (u.knowledge_id is not null or d.knowledge_id is not null);
alter table probe_areas.node add primary key (knowledge_id);
alter table probe_areas.node add column by_users text, add column users integer;
with u as (
  select n.knowledge_id, w.a1, count(*) as n
  from probe_areas.node n join probe_wd.c_art t using (knowledge_id)
  join probe_wd.claim c on c.value = t.item and c.prop in (101, 2579, 425, 641, 136)
  join probe_wd.c_art a on a.item = c.item join probe_areas.w w on w.knowledge_id = a.knowledge_id group by 1, 2),
s as (select knowledge_id, (array_agg(a1 order by n desc, a1))[1] as a1, sum(n) as users from u group by 1)
update probe_areas.node n set by_users = s.a1, users = s.users from s where s.knowledge_id = n.knowledge_id and s.users >= 3;
analyze probe_areas.node;

-- F: W plus one step over the field statements. The area of the target is W, and for an area node the area of its users.
create unlogged table probe_areas.f_vote as
select knowledge_id, area, sum(w) as w from (
  select knowledge_id, area, w from probe_areas.w_vote
  union all
  select a.knowledge_id, coalesce(tn.by_users, tw.a1), case when c.prop in (101, 2579, 641) then 3.0 else 1.5 end
  from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop in (101, 2579, 425, 641, 136, 1269, 921, 361)
  join probe_wd.c_art t on t.item = c.value left join probe_areas.w tw on tw.knowledge_id = t.knowledge_id
  left join probe_areas.node tn on tn.knowledge_id = t.knowledge_id
  where coalesce(tn.by_users, tw.a1) is not null) x
group by 1, 2;
create index on probe_areas.f_vote (knowledge_id);
create unlogged table probe_areas.f as
select knowledge_id, (array_agg(area order by w desc, area))[1] as a1,
       case when (array_agg(w order by w desc, area))[2] * 2 >= (array_agg(w order by w desc, area))[1] then (array_agg(area order by w desc, area))[2] end as a2
from probe_areas.f_vote group by 1;
alter table probe_areas.f add primary key (knowledge_id);
analyze probe_areas.f;
\echo === F: how many articles get an area, by kind
select coalesce(k.kind, 'none') as kind, count(*) as articles, count(f.knowledge_id) as with_area, round(100.0 * count(f.knowledge_id) / count(*), 1) as pct
from draft.article t left join draft.kind k using (knowledge_id) left join probe_areas.f f using (knowledge_id)
where t.record_kind = 0 group by 1 order by 2 desc;
select count(*) filter (where w.a1 is distinct from f.a1 and w.a1 is not null) as main_area_changed, count(*) filter (where w.a1 is null) as area_added
from probe_areas.f f left join probe_areas.w w using (knowledge_id);

create unlogged table probe_areas.g as
select f.knowledge_id, coalesce(n.by_users, f.a1) as a1, case when n.by_users is null then f.a2 end as a2
from probe_areas.f f left join probe_areas.node n using (knowledge_id)
union all
select n.knowledge_id, n.by_users, null from probe_areas.node n where n.by_users is not null and not exists (select 1 from probe_areas.f f where f.knowledge_id = n.knowledge_id);
alter table probe_areas.g add primary key (knowledge_id);
analyze probe_areas.g;
\echo === area nodes: the area by the users against the area by the classes of the node itself
select count(*) as nodes, count(by_users) as with_users, count(*) filter (where by_users is distinct from area and by_users is not null) as area_changed from probe_areas.node;

\echo === area nodes
select count(*) as nodes, count(*) filter (where uses >= 3) as used_as_area, count(*) filter (where discipline) as discipline_class,
       count(*) filter (where uses >= 3 and discipline) as both from probe_areas.node;
select coalesce(g.a1, 'no area') as large_area, count(*) as nodes, (array_agg(n.title order by n.uses desc))[1:6] as most_used
from probe_areas.node n left join probe_areas.g g using (knowledge_id) group by 1 order by 2 desc;

\echo === nesting of the nodes: a node is part of or a subclass of another node (Wikidata)
select count(*) as pairs, count(distinct n.knowledge_id) as nodes_with_a_parent
from probe_areas.node n join probe_wd.c_art a using (knowledge_id) join probe_wd.claim c on c.item = a.item and c.prop in (279, 361)
join probe_wd.c_art pa on pa.item = c.value join probe_areas.node p on p.knowledge_id = pa.knowledge_id and p.knowledge_id <> n.knowledge_id;

\echo === how articles reach the nodes
with st as (  -- a Wikidata statement of the article points to a node
  select distinct a.knowledge_id from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop in (101, 2579, 425, 641, 136, 1269, 921, 361)
  join probe_wd.c_art t on t.item = c.value join probe_areas.node n on n.knowledge_id = t.knowledge_id),
lk as (select c.from_id as knowledge_id, bool_or(c.place = 1) as in_lead from draft.candidate c join probe_areas.node n on n.knowledge_id = c.to_id group by 1)
select coalesce(k.kind, 'none') as kind, count(*) as articles,
       round(100.0 * count(st.knowledge_id) / count(*), 1) as by_statement_pct,
       round(100.0 * count(*) filter (where lk.in_lead) / count(*), 1) as link_in_lead_pct,
       round(100.0 * count(lk.knowledge_id) / count(*), 1) as any_link_pct,
       round(100.0 * count(*) filter (where st.knowledge_id is not null or lk.knowledge_id is not null) / count(*), 1) as either_pct
from draft.article t left join draft.kind k using (knowledge_id) left join st using (knowledge_id) left join lk using (knowledge_id)
where t.record_kind = 0 group by rollup (1) order by 2 desc;
