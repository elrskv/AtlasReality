-- Probe 020, step 6: the votes of every way for the reference sample.
--   W  Wikidata: classes, occupations, sport      F  W plus field statements (both from apply.sql)
--   C  categories of the article: the share of each area among the other articles of the category
--   L  links of the article: the areas of the articles it links to
--   V  vectors: the areas of the 30 nearest articles by the meaning of the first paragraph (model e5-small, probe 011)
-- C, L and V take the areas of the other articles from probe_areas.g (nodes.sql): F, and for an area node the area of its users.
-- Reads probe_areas, draft, probe_vec.d_e5s; writes probe_areas.cat_stat, vote and /tmp/areas_votes.tsv. One-off code.
-- Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f votes.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;

drop table if exists probe_areas.cat_stat, probe_areas.vote;

-- categories: how many articles of each area a category holds
create unlogged table probe_areas.cat_stat as
select c.category, f.a1 as area, count(*) as n from probe_areas.cat c join probe_areas.g f using (knowledge_id) group by 1, 2;
create index on probe_areas.cat_stat (category);
analyze probe_areas.cat_stat;
\echo === categories: how pure they are (the share of the largest area among the articles of a category with 5+ labelled articles)
with s as (select category, sum(n) as total, max(n) as top from probe_areas.cat_stat group by 1 having sum(n) >= 5)
select count(*) as categories, round(100.0 * sum(top) / sum(total), 1) as avg_share_of_the_top_area,
       round(100.0 * count(*) filter (where top >= 0.9 * total) / count(*), 1) as pct_categories_90_pure from s;

-- votes of every way for the reference sample
create unlogged table probe_areas.vote (knowledge_id integer, way text, area text, w double precision);
insert into probe_areas.vote select r.knowledge_id, 'W', v.area, v.w from probe_areas.ref r join probe_areas.w_vote v using (knowledge_id);
insert into probe_areas.vote select r.knowledge_id, 'F', v.area, v.w from probe_areas.ref r join probe_areas.f_vote v using (knowledge_id);
-- C: the share of an area among the other labelled articles of each category of the article
insert into probe_areas.vote
select r.knowledge_id, 'C', s.area, sum((s.n - case when own.a1 = s.area then 1 else 0 end)::float8 / (t.total - case when own.a1 is null then 0 else 1 end))
from probe_areas.ref r join probe_areas.cat c using (knowledge_id)
join (select category, sum(n) as total from probe_areas.cat_stat group by 1) t on t.category = c.category
join probe_areas.cat_stat s on s.category = c.category
left join probe_areas.g own on own.knowledge_id = r.knowledge_id
where t.total - case when own.a1 is null then 0 else 1 end >= 2
group by 1, 3 having sum((s.n - case when own.a1 = s.area then 1 else 0 end)::float8 / (t.total - case when own.a1 is null then 0 else 1 end)) > 0;
-- L: the areas of the link targets; a link in the first paragraph counts three times
insert into probe_areas.vote
select r.knowledge_id, 'L', f.a1, sum(case c.place when 1 then 3.0 else 1.0 end)
from probe_areas.ref r join draft.candidate c on c.from_id = r.knowledge_id join probe_areas.g f on f.knowledge_id = c.to_id group by 1, 3;
-- V: the areas of the 30 nearest articles by the vector of the first paragraph
set hnsw.ef_search = 200;
set enable_seqscan = off;
insert into probe_areas.vote
select r.knowledge_id, 'V', f.a1, sum(n.sim)
from probe_areas.ref r join probe_vec.d_e5s q on q.id = r.knowledge_id
cross join lateral (select d.id, 1 - (d.v <=> q.v) as sim from probe_vec.d_e5s d order by d.v <=> q.v limit 31) n
join probe_areas.g f on f.knowledge_id = n.id
where n.id <> r.knowledge_id group by 1, 3;
reset enable_seqscan;
select way, count(distinct knowledge_id) as articles_with_votes from probe_areas.vote group by 1 order by 1;

\echo === closeness of the large areas: links between articles of different areas, times the chance level
drop table if exists probe_areas.near;
create unlogged table probe_areas.near as
with e as (select f.a1 as a, t.a1 as b, count(*) as n from draft.candidate c join probe_areas.g f on f.knowledge_id = c.from_id
           join probe_areas.g t on t.knowledge_id = c.to_id group by 1, 2),
tot as (select sum(n) as n from e), ra as (select a, sum(n) as n from e group by 1), rb as (select b, sum(n) as n from e group by 1)
select e.a, e.b, e.n, (e.n * tot.n / (ra.n * rb.n))::float8 as lift from e, tot, ra, rb where ra.a = e.a and rb.b = e.b;
select a, round(100.0 * sum(n) filter (where a = b) / sum(n), 0) as links_inside_pct,
       (array_agg(b || ' ' || round((lift)::numeric, 1) order by lift desc) filter (where a <> b))[1:4] as nearest_areas
from probe_areas.near group by 1 order by 1;

\o /tmp/areas_votes.tsv
\pset tuples_only on
\pset format unaligned
select concat_ws(E'\t', knowledge_id, way, area, round(w::numeric, 4)) from probe_areas.vote order by knowledge_id, way, w desc;
\o
