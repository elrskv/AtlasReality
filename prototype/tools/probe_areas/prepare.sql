-- Probe 020, step 1: what the labelling needs.
-- Reads draft, probe_wd, probe_ways.pop; writes schema probe_areas (unlogged tables) and three files in /tmp.
--   ref   a sample of articles for the reference labelling: for every kind half are well-known, half are random
--   occ   the 600 most frequent occupations of the articles about people
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f prepare.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;  -- the container has 64 MB of shared memory: parallel hashes do not fit

create schema if not exists probe_areas;
drop table if exists probe_areas.ref, probe_areas.occ;

create unlogged table probe_areas.ref as
with a as (
  select t.knowledge_id, t.title, coalesce(k.kind, 'none') as kind, left(regexp_replace(coalesce(t.lead, ''), '\s+', ' ', 'g'), 320) as lead,
         coalesce(p.clicks_in, 0) as clicks_in
  from draft.article t left join draft.kind k using (knowledge_id) left join probe_ways.pop p using (knowledge_id)
  where t.record_kind = 0 and coalesce(k.kind, 'none') in ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact', 'concept', 'none')
    and length(coalesce(t.lead, '')) > 60),
r as (select *, row_number() over (partition by kind order by clicks_in desc, knowledge_id) as pop_rank from a),
known as (select *, row_number() over (partition by kind order by md5('k' || knowledge_id)) as rn from r where pop_rank <= 3000),
rnd as (select *, row_number() over (partition by kind order by md5('r' || knowledge_id)) as rn from r where pop_rank > 3000)
select knowledge_id, title, kind, lead, true as known from known where rn <= case kind when 'concept' then 60 when 'none' then 15 else 30 end
union all
select knowledge_id, title, kind, lead, false from rnd where rn <= case kind when 'concept' then 60 when 'none' then 15 else 30 end;
alter table probe_areas.ref add primary key (knowledge_id);

\echo === the reference sample
select kind, count(*) filter (where known) as known, count(*) filter (where not known) as random from probe_areas.ref group by 1 order by 1;

create unlogged table probe_areas.occ as
with o as (select c.value as occ, count(*) as n from probe_wd.c_art a join probe_wd.claim c on c.item = a.item and c.prop = 106
           join draft.kind k on k.knowledge_id = a.knowledge_id and k.kind = 'person' group by 1)
select o.occ, o.n, (select l.label from probe_wd.label l where l.item = o.occ limit 1) as label,
       (select string_agg(title, '; ') from (select a.title from probe_wd.claim c join probe_wd.c_art a on a.item = c.item
                                            where c.prop = 106 and c.value = o.occ order by md5(a.knowledge_id::text) limit 3) x) as examples
from (select * from o order by n desc limit 600) o;
alter table probe_areas.occ add primary key (occ);
select count(*) as occupations, sum(n) as marks, count(*) filter (where label is null) as without_a_label from probe_areas.occ;

\o /tmp/areas_ref.tsv
\pset tuples_only on
\pset format unaligned
select concat_ws(E'\t', knowledge_id, kind, title, lead) from probe_areas.ref order by md5('o' || knowledge_id);
\o /tmp/areas_occ.tsv
select concat_ws(E'\t', occ, coalesce(label, ''), n, coalesce(examples, '')) from probe_areas.occ order by n desc;
\o
