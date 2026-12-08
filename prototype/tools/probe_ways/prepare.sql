-- Probe 018, step 1: the test set for the rule of the first three ways from a star.
-- Reads draft; writes its own schema probe_ways. Schemas atlas and draft are not touched.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f prepare.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

create schema if not exists probe_ways;
drop table if exists probe_ways.pop, probe_ways.source, probe_ways.cand;

-- how often a knowledge is linked to and gone to: its weight as a target
create unlogged table probe_ways.pop as
select to_id as knowledge_id, count(*) as inbound, coalesce(sum(clicks), 0) as clicks_in
from draft.candidate group by 1;
alter table probe_ways.pop add primary key (knowledge_id);
analyze probe_ways.pop;

-- 60 well-known knowledge items with 30-250 candidates: half of them concepts, the rest of other kinds
create unlogged table probe_ways.source as
with known as (
  select a.knowledge_id, a.title, k.kind, p.clicks_in,
         (select count(*) from draft.candidate c join draft.article t on t.knowledge_id = c.to_id where c.from_id = a.knowledge_id and t.record_kind = 0) as n_cand,
         row_number() over (partition by k.kind order by p.clicks_in desc) as rank_in_kind
  from draft.article a join draft.kind k using (knowledge_id) join probe_ways.pop p using (knowledge_id)
  where a.record_kind = 0),
pool as (
  select *, row_number() over (partition by kind order by md5(title || 'ways')) as pick
  from known where rank_in_kind <= 3000 and n_cand between 30 and 250)
select knowledge_id, title, kind, n_cand, clicks_in, row_number() over (order by md5(title)) as n
from pool
where pick <= case kind when 'concept' then 30 when 'natural_object' then 8 when 'person' then 6 when 'place' then 6
                        when 'event' then 4 when 'work' then 3 when 'organization' then 3 else 0 end;
alter table probe_ways.source add primary key (knowledge_id);

\echo === sources
select kind, count(*), min(n_cand), max(n_cand), round(avg(n_cand)) as avg_cand from probe_ways.source group by 1 order by 2 desc;
\pset format unaligned
select string_agg(title, '; ' order by n) from probe_ways.source;
\pset format aligned

-- every candidate of a source with what is known about the pair
create unlogged table probe_ways.cand as
select s.knowledge_id as from_id, c.to_id, t.title, c.place, coalesce(c.clicks, 0) as clicks,
       exists (select 1 from draft.candidate r where r.from_id = c.to_id and r.to_id = c.from_id) as mutual,
       k.kind, coalesce(p.inbound, 0) as inbound, t.text_bytes
from probe_ways.source s join draft.candidate c on c.from_id = s.knowledge_id
join draft.article t on t.knowledge_id = c.to_id and t.record_kind = 0
left join draft.kind k on k.knowledge_id = c.to_id left join probe_ways.pop p on p.knowledge_id = c.to_id;
alter table probe_ways.cand add primary key (from_id, to_id);
select count(*) as candidate_pairs from probe_ways.cand;

-- the files for choosing by the AI: four parts of 15 sources; candidates in an order that says nothing
\pset format unaligned
\pset tuples_only on
\o /tmp/ways_in.tsv
select concat_ws(E'	', (s.n - 1) / 15, s.knowledge_id, s.title, coalesce(replace(replace(left(a.lead, 300), E'	', ' '), E'
', ' '), ''),
       (select string_agg(c.title, '; ' order by md5(c.title || s.title)) from probe_ways.cand c where c.from_id = s.knowledge_id))
from probe_ways.source s join draft.article a using (knowledge_id) order by s.n;
\o
