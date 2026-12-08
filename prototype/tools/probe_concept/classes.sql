-- Probe 016, step 3: the classes the articles of the draft point at, with their ancestors and the distance to each.
-- Reads probe_wd; writes unlogged tables probe_wd.c_class, probe_wd.c_up and the file /load/concept/classes.tsv.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f classes.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

drop table if exists probe_wd.c_class, probe_wd.c_up;

-- a class is what an article is an instance of (P31) or a subclass of (P279)
create unlogged table probe_wd.c_class as
select c.value as class,
       count(*) filter (where c.prop = 31)::int as n_inst,
       count(*) filter (where c.prop = 279)::int as n_sub
from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop in (31, 279)
group by 1;
alter table probe_wd.c_class add primary key (class);
analyze probe_wd.c_class;

-- every ancestor by "subclass of" with the shortest distance, up to 12 steps
create unlogged table probe_wd.c_up as
with recursive up (class, anc, depth) as (
    select class, class, 0 from probe_wd.c_class
    union
    select u.class, c.value, u.depth + 1 from up u join probe_wd.claim c on c.item = u.anc and c.prop = 279 where u.depth < 12)
select class, anc, min(depth)::int as depth from up group by 1, 2;
create index on probe_wd.c_up (class, depth);
create index on probe_wd.c_up (anc);
analyze probe_wd.c_up;

\echo === classes and how many of them cover the class marks of the articles
with o as (select class, n_inst + n_sub as n, row_number() over (order by n_inst + n_sub desc, class) as rn,
                  sum(n_inst + n_sub) over (order by n_inst + n_sub desc, class) as cum, sum(n_inst + n_sub) over () as total from probe_wd.c_class)
select max(rn) as classes, max(total) as marks,
       min(rn) filter (where cum >= 0.90 * total) as for_90, min(rn) filter (where cum >= 0.95 * total) as for_95,
       min(rn) filter (where cum >= 0.97 * total) as for_97, min(rn) filter (where cum >= 0.98 * total) as for_98,
       min(rn) filter (where cum >= 0.99 * total) as for_99,
       count(*) filter (where n >= 20) as with_20_or_more, count(*) filter (where n >= 10) as with_10_or_more from o;
select count(*) as pairs, max(depth) as max_depth from probe_wd.c_up;
