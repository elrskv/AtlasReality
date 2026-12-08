-- Probe 016, step 2: what is inside the articles without a named kind, and which classes hide inside the named kinds.
-- Reads probe_wd; writes temporary tables only.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f explore.sql

\encoding UTF8
\pset footer off
set work_mem = '1GB';

create temp table rest as select * from probe_wd.c_art where kind is null and p31;
create temp table rc as select r.knowledge_id, c.value as class from rest r join probe_wd.claim c on c.item = r.item and c.prop = 31;
analyze rc;

\echo === 1. "other, has P31": how many classes cover the articles
with f as (select class, count(distinct knowledge_id) as n from rc group by 1),
     o as (select class, n, row_number() over (order by n desc) as rn, sum(n) over (order by n desc, class) as cum, sum(n) over () as total from f)
select max(rn) filter (where cum <= 0.5 * total) as classes_for_50, max(rn) filter (where cum <= 0.8 * total) as classes_for_80,
       max(rn) filter (where cum <= 0.9 * total) as classes_for_90, max(rn) as classes, max(total) as class_marks from o;

\echo === 2. "other, has P31": ancestors that cover the most articles
select u.anc, l.label, count(distinct rc.knowledge_id) as articles
from rc join probe_wd.class_up u on u.class = rc.class left join probe_wd.label l on l.item = u.anc
group by 1, 2 order by 3 desc limit 120;

\echo === 3. named kinds whose article is itself a class (has P279): how many, and a sample
select kind, count(*) from probe_wd.c_art where kind is not null and p279 group by 1 order by 2 desc;
select kind, title, (select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value where c.item = a.item and c.prop = 31) as p31,
       (select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value where c.item = a.item and c.prop = 279) as p279
from (select *, row_number() over (partition by kind order by md5(title)) as rn from probe_wd.c_art where kind is not null and kind not in ('wikimedia page') and p279) a
where rn <= 14 order by kind, rn;

\echo === 4. "no P31 and no P279" with an item: used as a class by others?
select count(*) as articles, count(*) filter (where n_inst > 0 or n_sub > 0) as used_as_a_class from probe_wd.c_art where item is not null and not p31 and not p279;
