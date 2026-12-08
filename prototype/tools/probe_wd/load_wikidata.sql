-- Probe 013, step 4: load what wikidata_parse.py collected. Reads /load/wd/*.tsv (data\probe_pg\wd on the host).
-- Everything goes to schema probe_wd; nothing else is touched.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f load_wikidata.sql

\encoding UTF8
\pset footer off
\timing on
set maintenance_work_mem = '2GB';

drop table if exists probe_wd.label, probe_wd.descr, probe_wd.alias, probe_wd.claim, probe_wd.val, probe_wd.class_up cascade;
create unlogged table probe_wd.label (item bigint not null, label text not null);
create unlogged table probe_wd.descr (item bigint not null, descr text not null);
create unlogged table probe_wd.alias (item bigint not null, alias text not null);
create unlogged table probe_wd.claim (item bigint not null, prop int not null, value bigint not null);
create unlogged table probe_wd.val (item bigint not null, prop int not null, kind "char" not null, value text not null);

copy probe_wd.label from '/load/wd/labels.tsv';
copy probe_wd.descr from '/load/wd/descr.tsv';
copy probe_wd.alias from '/load/wd/aliases.tsv';
copy probe_wd.claim from '/load/wd/claims.tsv';
copy probe_wd.val from '/load/wd/values.tsv';

create index on probe_wd.label (item);
create index on probe_wd.descr (item);
create index on probe_wd.alias (item);
create index on probe_wd.claim (item, prop);
create index on probe_wd.claim (value, prop);
create index on probe_wd.val (item, prop);
analyze probe_wd.label; analyze probe_wd.descr; analyze probe_wd.alias; analyze probe_wd.claim; analyze probe_wd.val;

\echo === rows
select 'label' as t, count(*), count(distinct item) as items from probe_wd.label
union all select 'descr', count(*), count(distinct item) from probe_wd.descr
union all select 'alias', count(*), count(distinct item) from probe_wd.alias
union all select 'claim', count(*), count(distinct item) from probe_wd.claim
union all select 'val', count(*), count(distinct item) from probe_wd.val;

-- Every class that an article of the draft is an instance of (P31), with all its ancestors by "subclass of" (P279).
create unlogged table probe_wd.class_up as
with recursive start as (
    select distinct c.value as class
    from draft.article a join probe_wd.page_item p using (wiki_page_id)
    join probe_wd.claim c on c.item = p.item and c.prop = 31
    where a.record_kind = 0),
up (class, anc) as (
    select class, class from start
    union
    select u.class, c.value from up u join probe_wd.claim c on c.item = u.anc and c.prop = 279)
select class, anc from up;
create index on probe_wd.class_up (class, anc);
create index on probe_wd.class_up (anc);
analyze probe_wd.class_up;
select count(*) as class_ancestor_pairs, count(distinct class) as classes from probe_wd.class_up;

\echo === size of the schema
select pg_size_pretty(sum(pg_total_relation_size(c.oid))) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'probe_wd' and c.relkind = 'r';
