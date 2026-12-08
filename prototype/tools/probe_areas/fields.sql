-- Probe 020, step 2: which articles Wikidata itself uses as an area.
-- An article is "used as an area" when other articles point to it with: field of work (P101), studied by (P2579),
-- field of this occupation (P425), sport (P641), genre (P136), facet of (P1269), main subject (P921), part of (P361).
-- Reads probe_wd and draft.kind; writes probe_areas.field. One-off code.

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;

drop table if exists probe_areas.field;
create unlogged table probe_areas.field as
select t.knowledge_id, t.title, c.prop, count(*) as uses
from probe_wd.claim c join probe_wd.c_art a on a.item = c.item join probe_wd.c_art t on t.item = c.value
where c.prop in (101, 2579, 425, 641, 136, 1269, 921, 361)
group by 1, 2, 3;
create index on probe_areas.field (knowledge_id);

\echo === articles used as an area, by the property
select prop, count(*) as articles, count(*) filter (where uses >= 3) as used_3_times, count(*) filter (where uses >= 10) as used_10_times, sum(uses) as uses
from probe_areas.field group by 1 order by 5 desc;

\echo === the same articles by kind: field of work, studied by, field of occupation, sport, genre (used 3+ times in sum)
with f as (select knowledge_id, sum(uses) as uses from probe_areas.field where prop in (101, 2579, 425, 641, 136) group by 1 having sum(uses) >= 3)
select coalesce(k.kind, 'none') as kind, count(*) as articles, sum(uses) as uses from f left join draft.kind k using (knowledge_id) group by 1 order by 2 desc;

\echo === the most used: field of work and studied by
select title, sum(uses) as uses from probe_areas.field where prop in (101, 2579, 425) group by 1 order by 2 desc limit 60;

\echo === the most used: genre
select title, sum(uses) as uses from probe_areas.field where prop = 136 group by 1 order by 2 desc limit 25;

\echo === the most used: part of
select title, sum(uses) as uses from probe_areas.field where prop = 361 group by 1 order by 2 desc limit 25;

\echo === articles that are an instance of a discipline-like class
select l.label as class, count(*) as articles
from probe_wd.claim c join probe_wd.c_art a on a.item = c.item left join probe_wd.label l on l.item = c.value
where c.prop = 31 and c.value in (11862829, 2465832, 2267705, 336, 4671286, 1047113, 1936384, 31629, 188451, 223393, 201658, 483394, 8148, 9174, 12136, 2996394, 28640, 1914636, 349)
group by 1 order by 2 desc;
