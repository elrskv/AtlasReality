-- Probe 020, step 8: place and time as axes of their own - how many articles Wikidata gives a place and a date, by kind.
--   place  a country, a citizenship, a territory, a location, a headquarters, a country of origin, a place of birth, or coordinates
--   time   any date statement (birth, foundation, publication, start, point in time, ...)
-- Reads probe_wd, draft.kind; writes nothing. One-off code.
\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;
with p as (select distinct item from probe_wd.claim where prop in (17, 27, 131, 276, 159, 495, 19)
           union select distinct item from probe_wd.val where kind = 'c'),
t as (select distinct item from probe_wd.val where kind = 't')
select coalesce(k.kind, 'none') as kind, count(*) as articles,
       round(100.0 * count(p.item) / count(*), 1) as with_place_pct, round(100.0 * count(t.item) / count(*), 1) as with_date_pct
from draft.article a left join draft.kind k using (knowledge_id) left join probe_wd.c_art w using (knowledge_id)
left join p on p.item = w.item left join t on t.item = w.item
where a.record_kind = 0 group by rollup (1) order by 2 desc;
