-- Probe 016, step 5: the kind of every article from the labelled classes.
-- A class without a label takes the kind of its nearest labelled ancestor. An article takes the kind of its nearest class.
-- Reads probe_wd, /tmp/class_kind.tsv and /tmp/class_kind_fix.tsv (class, kind, label - copies of the files next to this one);
-- writes unlogged tables probe_wd.c_label, c_ckind, c_kind.
-- class_kind.tsv is the labelling by the model; class_kind_fix.tsv is ten labels set by hand after reading the samples, it wins.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f apply.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

drop table if exists probe_wd.c_label, probe_wd.c_prio, probe_wd.c_ckind, probe_wd.c_kind;

create unlogged table probe_wd.c_label (class bigint primary key, kind text not null, label text);
\copy probe_wd.c_label from '/tmp/class_kind.tsv'
create temp table fix (class bigint primary key, kind text not null, label text);
\copy fix from '/tmp/class_kind_fix.tsv'
insert into probe_wd.c_label select * from fix on conflict (class) do update set kind = excluded.kind;

-- when two classes at the same distance disagree, the kind higher in this list wins
create unlogged table probe_wd.c_prio (kind text primary key, prio int not null);
insert into probe_wd.c_prio values ('service', 1), ('person', 2), ('overview', 3), ('fictional', 4), ('natural_object', 5), ('place', 6),
 ('organization', 7), ('event', 8), ('work', 9), ('artifact', 10), ('concept', 11);

\echo === labels
select kind, count(*) as classes from probe_wd.c_label group by 1 order by 2 desc;

-- kind of a class: its own label, or the label of the nearest ancestor that says something
create unlogged table probe_wd.c_ckind as
select distinct on (u.class) u.class, l.kind, u.depth, u.anc as from_class
from probe_wd.c_up u join probe_wd.c_label l on l.class = u.anc and l.kind <> 'too_general' join probe_wd.c_prio p on p.kind = l.kind
order by u.class, u.depth, p.prio, u.anc;
alter table probe_wd.c_ckind add primary key (class);
analyze probe_wd.c_ckind;

\echo === classes: how far the label was taken from
select depth, count(*) as classes, sum(c.n_inst + c.n_sub) as marks from probe_wd.c_ckind k join probe_wd.c_class c using (class) group by 1 order by 1;
select count(*) as classes_without_a_kind, sum(n_inst + n_sub) as marks from probe_wd.c_class c where not exists (select 1 from probe_wd.c_ckind k where k.class = c.class);

-- kind of an article
create unlogged table probe_wd.c_kind as
select a.knowledge_id, a.title, a.item, a.p31, a.p279,
       i.kind as kind_p31, i.depth as depth_p31,
       s.kind as kind_p279, s.depth as depth_p279,
       -- a date or coordinates, or a country, a place, a headquarters, a country of origin, a sport: the mark of one single thing
       exists (select 1 from probe_wd.val v where v.item = a.item)
         or exists (select 1 from probe_wd.claim c where c.item = a.item and c.prop in (17, 131, 276, 159, 495, 641)) as dated_or_placed,
       null::text as kind, null::text as how
from probe_wd.c_art a
left join lateral (select k.kind, k.depth from probe_wd.claim c join probe_wd.c_ckind k on k.class = c.value join probe_wd.c_prio p on p.kind = k.kind
                   where c.item = a.item and c.prop = 31 order by k.depth, p.prio limit 1) i on true
left join lateral (select k.kind, k.depth from probe_wd.claim c join probe_wd.c_ckind k on k.class = c.value join probe_wd.c_prio p on p.kind = k.kind
                   where c.item = a.item and c.prop = 279 order by k.depth, p.prio limit 1) s on true;

-- the rule:
--   1. the article is an instance of something: the kind of that class;
--   2. it is only a subclass of something: a kind of things - natural, man-made and fictional things keep their kind, everything else is a concept;
--   3. it is an instance of one single thing (a place, an organization, a work, an event) and a subclass at once,
--      and carries no date, no coordinates, no country, no location and no sport: a concept.
update probe_wd.c_kind set
  kind = case when kind_p31 is not null and not (kind_p31 in ('place', 'organization', 'work', 'event') and p279 and not dated_or_placed) then kind_p31
              when kind_p31 is not null then 'concept'
              when kind_p279 in ('natural_object', 'artifact', 'fictional', 'service') then kind_p279
              when kind_p279 is not null then 'concept' end,
  how = case when kind_p31 is not null and not (kind_p31 in ('place', 'organization', 'work', 'event') and p279 and not dated_or_placed) then 'instance'
             when kind_p31 is not null then 'instance, but a class itself'
             when kind_p279 is not null then 'subclass' end;
create index on probe_wd.c_kind (kind);
analyze probe_wd.c_kind;

\echo === kind of the articles
select coalesce(kind, 'undefined') as kind, count(*) as articles, round(100.0 * count(*) / sum(count(*)) over (), 2) as pct,
       count(*) filter (where how = 'instance') as as_instance,
       count(*) filter (where how = 'instance, but a class itself') as class_itself,
       count(*) filter (where how = 'subclass') as as_subclass
from probe_wd.c_kind group by 1 order by 2 desc;

\echo === undefined: why
select case when item is null then 'no Wikidata item' when not p31 and not p279 then 'no class at all' else 'classes without a labelled ancestor' end as why, count(*)
from probe_wd.c_kind where kind is null group by 1 order by 2 desc;

\echo === against the roots of probe 013
select coalesce(a.kind, case when a.p31 then 'other, has P31' when a.p279 then 'class: P279 only' else 'no class' end) as probe_013, coalesce(k.kind, 'undefined') as now, count(*)
from probe_wd.c_art a join probe_wd.c_kind k using (knowledge_id) group by 1, 2 having count(*) >= 300 order by 1, 3 desc;
