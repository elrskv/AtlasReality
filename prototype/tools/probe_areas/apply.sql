-- Probe 020, step 4: the large area of every article from Wikidata (way W):
-- the labelled class (the nearest labelled ancestor), the labelled occupations of a person, the sport.
-- Reads probe_wd, draft, /tmp/class_area.tsv, /tmp/occupation_area.tsv, /tmp/ref_area.tsv;
-- writes unlogged tables in probe_areas. Next: nodes.sql, then votes.sql. One-off code.
-- Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f apply.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;

drop table if exists probe_areas.cls_area, probe_areas.occ_area, probe_areas.ref_area, probe_areas.c_area, probe_areas.w_vote, probe_areas.w,
                     probe_areas.f_vote, probe_areas.f, probe_areas.g;

create unlogged table probe_areas.cls_area (class bigint primary key, a1 text not null, a2 text, label text);
\copy probe_areas.cls_area from '/tmp/class_area.tsv'
create unlogged table probe_areas.occ_area (occ bigint primary key, a1 text not null, a2 text, label text);
\copy probe_areas.occ_area from '/tmp/occupation_area.tsv'
create unlogged table probe_areas.ref_area (knowledge_id integer primary key, a1 text not null, a2 text);
\copy probe_areas.ref_area from '/tmp/ref_area.tsv'
update probe_areas.cls_area set a2 = null where a2 = '';
update probe_areas.occ_area set a2 = null where a2 = '';
update probe_areas.ref_area set a2 = null where a2 = '';

-- area of a class: its own label or the labels of the nearest labelled ancestors.
-- When the nearest label is "any" the class has no area: "human" must not take "living nature" from "organism".
create unlogged table probe_areas.c_area as
with n as (select u.class, min(u.depth) as depth from probe_wd.c_up u join probe_areas.cls_area l on l.class = u.anc group by 1)
select u.class, u.depth, l.a1, l.a2
from n join probe_wd.c_up u on u.class = n.class and u.depth = n.depth join probe_areas.cls_area l on l.class = u.anc and l.a1 <> 'any';
create index on probe_areas.c_area (class);
analyze probe_areas.c_area;
\echo === classes: how far the area was taken from
select depth, count(distinct class) as classes from probe_areas.c_area group by 1 order by 1;

-- W: votes of an article
create unlogged table probe_areas.w_vote as
with cl as (  -- the classes of the article: instance of, and subclass of when there is no instance of
  select a.knowledge_id, c.value as class, c.prop from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop in (31, 279)),
near as (
  select cl.knowledge_id, ca.a1, ca.a2, ca.depth, cl.prop,
         min(ca.depth + case cl.prop when 31 then 0 else 100 end) over (partition by cl.knowledge_id) as best
  from cl join probe_areas.c_area ca on ca.class = cl.class),
v as (
  select knowledge_id, a1 as area, 2.0 as w, 'class' as src from near where depth + case prop when 31 then 0 else 100 end = best
  union all select knowledge_id, a2, 1.0, 'class' from near where depth + case prop when 31 then 0 else 100 end = best and a2 is not null
  union all select a.knowledge_id, o.a1, 2.0, 'occupation' from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop = 106
            join probe_areas.occ_area o on o.occ = c.value and o.a1 <> 'any'
  union all select a.knowledge_id, o.a2, 1.0, 'occupation' from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop = 106
            join probe_areas.occ_area o on o.occ = c.value and o.a2 is not null
  union all select distinct a.knowledge_id, 'sport', 3.0, 'sport' from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop = 641)
select knowledge_id, area, sum(w) as w from v group by 1, 2;
create index on probe_areas.w_vote (knowledge_id);

create unlogged table probe_areas.w as
select knowledge_id, (array_agg(area order by w desc, area))[1] as a1,
       case when (array_agg(w order by w desc, area))[2] * 2 >= (array_agg(w order by w desc, area))[1] then (array_agg(area order by w desc, area))[2] end as a2
from probe_areas.w_vote group by 1;
alter table probe_areas.w add primary key (knowledge_id);
analyze probe_areas.w;

\echo === W: how many articles get an area, by kind
select coalesce(k.kind, 'none') as kind, count(*) as articles, count(w.knowledge_id) as with_area, round(100.0 * count(w.knowledge_id) / count(*), 1) as pct
from draft.article t left join draft.kind k using (knowledge_id) left join probe_areas.w w using (knowledge_id)
where t.record_kind = 0 group by 1 order by 2 desc;
select count(*) as articles, count(w.knowledge_id) as with_area, round(100.0 * count(w.knowledge_id) / count(*), 1) as pct
from draft.article t left join probe_areas.w w using (knowledge_id) where t.record_kind = 0;

\echo === W: articles by area
select a1, count(*) as articles, round(100.0 * count(*) / sum(count(*)) over (), 1) as pct, count(a2) as with_second from probe_areas.w group by 1 order by 2 desc;
