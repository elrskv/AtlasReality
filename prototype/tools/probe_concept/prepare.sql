-- Probe 016, step 1: one row per article of the draft with what the rule for concepts needs.
-- Reads draft and probe_wd; writes unlogged tables probe_wd.c_art and probe_wd.c_root only.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f prepare.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

drop table if exists probe_wd.c_art, probe_wd.c_root;

-- roots of the kinds that name one single thing; the smaller prio wins
create unlogged table probe_wd.c_root (anc bigint primary key, kind text not null, prio int not null);
insert into probe_wd.c_root values
 (4167410, 'wikimedia page', 1), (13406463, 'wikimedia page', 1), (4167836, 'wikimedia page', 1), (17442446, 'wikimedia page', 1),
 (5, 'person', 2),
 (16521, 'taxon', 3),
 (14897293, 'fictional', 4),
 (6999, 'celestial body', 5),
 (27096213, 'place', 6), (618123, 'place', 6), (17334923, 'place', 6),
 (43229, 'organization', 7),
 (386724, 'work', 8), (17537576, 'work', 8),
 (1656682, 'event', 9), (1190554, 'event', 9);

create unlogged table probe_wd.c_art as
select a.knowledge_id, a.title, a.text_bytes, p.item,
       (select r.kind from probe_wd.claim c join probe_wd.class_up u on u.class = c.value join probe_wd.c_root r on r.anc = u.anc
        where c.item = p.item and c.prop = 31 order by r.prio limit 1) as kind,
       exists (select 1 from probe_wd.claim c where c.item = p.item and c.prop = 31) as p31,
       exists (select 1 from probe_wd.claim c where c.item = p.item and c.prop = 279) as p279,
       (select count(*) from probe_wd.claim c where c.value = p.item and c.prop = 31)::int as n_inst,    -- articles that are instances of it
       (select count(*) from probe_wd.claim c where c.value = p.item and c.prop = 279)::int as n_sub      -- items that are subclasses of it
from draft.article a left join probe_wd.page_item p using (wiki_page_id) where a.record_kind = 0;
create index on probe_wd.c_art (knowledge_id);
create index on probe_wd.c_art (item);
analyze probe_wd.c_art;

\echo === kind by roots x "is a class itself"
select coalesce(kind, case when p31 then 'other, has P31' when p279 then 'class: P279 only' when item is null then 'no item' else 'no P31 and no P279' end) as kind,
       count(*) as articles,
       count(*) filter (where p279) as has_p279,
       count(*) filter (where n_inst > 0) as has_instances,
       count(*) filter (where n_sub > 0) as has_subclasses,
       count(*) filter (where p279 or n_inst > 0 or n_sub > 0) as is_a_class
from probe_wd.c_art group by 1 order by 2 desc;
