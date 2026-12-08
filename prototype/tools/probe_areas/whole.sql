-- Probe 020, step 9: the large areas of every article of the base by the sum of three ways without vectors
-- (Wikidata F, categories C, links L; each way's votes are brought to a sum of one). On the reference sample this sum
-- is as good as the sum with vectors (measure.py), and it is cheap: no nearest-neighbour search over 1.85 million vectors.
-- Reads probe_areas (apply.sql, nodes.sql, votes.sql), draft; writes probe_areas.area. Nothing outside probe_areas is changed.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f whole.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '2GB';
set max_parallel_workers_per_gather = 0;

drop table if exists probe_areas.area;
create temp table cat_total as select category, sum(n) as total from probe_areas.cat_stat group by 1;
create index on cat_total (category);
analyze cat_total;

create temp table v as
select knowledge_id, 'F' as way, area, w::float8 as w from probe_areas.f_vote
union all
-- C: the share of an area among the other labelled articles of each category of the article
select c.knowledge_id, 'C', s.area, sum((s.n - case when own.a1 = s.area then 1 else 0 end)::float8 / (t.total - case when own.a1 is null then 0 else 1 end))
from probe_areas.cat c join cat_total t on t.category = c.category join probe_areas.cat_stat s on s.category = c.category
left join probe_areas.g own on own.knowledge_id = c.knowledge_id
where t.total - case when own.a1 is null then 0 else 1 end >= 2
group by 1, 3 having sum((s.n - case when own.a1 = s.area then 1 else 0 end)::float8 / (t.total - case when own.a1 is null then 0 else 1 end)) > 0
union all
-- L: the areas of the link targets; a link in the first paragraph counts three times
select c.from_id, 'L', g.a1, sum(case c.place when 1 then 3.0 else 1.0 end)
from draft.candidate c join probe_areas.g g on g.knowledge_id = c.to_id group by 1, 3;

create unlogged table probe_areas.area as
with n as (select knowledge_id, area, sum(w / tot) as w from (select *, sum(w) over (partition by knowledge_id, way) as tot from v) x group by 1, 2),
r as (select knowledge_id, array_agg(area order by w desc, area) as a, array_agg(w order by w desc, area) as w, sum(w) as total from n group by 1)
select r.knowledge_id, r.a[1] as a1, (r.w[1] / r.total)::real as w1,
       case when r.w[2] * 2 >= r.w[1] then r.a[2] end as a2, case when r.w[2] * 2 >= r.w[1] then (r.w[2] / r.total)::real end as w2
from r join draft.article t on t.knowledge_id = r.knowledge_id and t.record_kind = 0;
alter table probe_areas.area add primary key (knowledge_id);
analyze probe_areas.area;

\echo === how many articles get a large area, by kind
select coalesce(k.kind, 'none') as kind, count(*) as articles, round(100.0 * count(a.knowledge_id) / count(*), 1) as with_area_pct,
       round(100.0 * count(a.a2) / count(*), 1) as with_second_pct
from draft.article t left join draft.kind k using (knowledge_id) left join probe_areas.area a using (knowledge_id)
where t.record_kind = 0 group by rollup (1) order by 2 desc;

\echo === articles by area: the whole base and the concepts
select a.a1, count(*) as articles, round(100.0 * count(*) / sum(count(*)) over (), 1) as pct,
       count(*) filter (where k.kind = 'concept') as concepts,
       round(100.0 * count(*) filter (where k.kind = 'concept') / sum(count(*) filter (where k.kind = 'concept')) over (), 1) as concepts_pct
from probe_areas.area a left join draft.kind k using (knowledge_id) group by 1 order by 2 desc;

\echo === against Wikidata alone (F): the same main area, another one, F was silent
select count(*) filter (where f.a1 = a.a1) as same, count(*) filter (where f.a1 <> a.a1) as another, count(*) filter (where f.a1 is null) as f_silent
from probe_areas.area a left join probe_areas.f f using (knowledge_id);

\echo === the check on the reference sample: must match the row "sum: F 1, C 1, L 1" of measure.py
select count(*) as articles, count(a.knowledge_id) as with_area,
       round(100.0 * count(*) filter (where a.a1 in (r.a1, r.a2)) / count(*), 0) as right_pct, round(100.0 * count(*) filter (where a.a1 = r.a1) / count(*), 0) as main_is_main_pct
from probe_areas.ref_area r left join probe_areas.area a using (knowledge_id);
select count(*) as rows, pg_size_pretty(pg_total_relation_size('probe_areas.area')) as size from probe_areas.area;
