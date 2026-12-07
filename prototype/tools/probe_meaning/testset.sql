-- Probe 011, step 1: a test set built without AI, and the text indexes for the method without a model.
-- Test set: random Wikipedia redirects whose target is a knowledge. The redirect plays the role of
-- "a name the registry does not have": it is hidden from the name search, the target is the right answer.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f testset.sql

\encoding UTF8
\timing on
set maintenance_work_mem = '1GB';

drop table if exists probe_vec.test, probe_vec.nm, probe_vec.doc cascade;

-- searchable side: knowledge only (record_kind 0)
create table probe_vec.doc as
select a.knowledge_id, a.title, coalesce(a.lead, '') as lead,
       setweight(to_tsvector('russian', a.title), 'A') || setweight(to_tsvector('russian', coalesce(a.lead, '')), 'B') as tsv
from draft.article a where a.record_kind = 0;
alter table probe_vec.doc add primary key (knowledge_id);
create index doc_tsv on probe_vec.doc using gin (tsv);

create table probe_vec.nm as
select n.knowledge_id, n.norm from draft.name n join draft.article a using (knowledge_id) where a.record_kind = 0;
create index nm_trgm on probe_vec.nm using gin (norm gin_trgm_ops);
create index nm_norm on probe_vec.nm (norm);

select setseed(0.11);
create table probe_vec.test as
with pool as (
    select n.name as query, n.norm as qnorm, n.knowledge_id as target_id, a.title
    from draft.name n join draft.article a using (knowledge_id)
    where n.source = 2 and a.record_kind = 0 and n.norm <> atlas.norm(a.title)
      and length(n.norm) >= 3
      and not exists (select 1 from draft.name o where o.norm = n.norm and o.knowledge_id <> n.knowledge_id)
    order by random() limit 3000
)
select row_number() over ()::int as test_id, query, qnorm, target_id, title,
       similarity(qnorm, atlas.norm(title))::real as title_sim,
       (select count(*) from unnest(tsvector_to_array(to_tsvector('russian', query))) q
        where q = any (tsvector_to_array(to_tsvector('russian', title))))::int as shared_words,
       null::text as bucket
from pool;
alter table probe_vec.test add primary key (test_id);

-- easy: nearly the same spelling; hard: no word in common with the title; the rest in between
update probe_vec.test set bucket = case
    when title_sim >= 0.5 then 'spelling'
    when shared_words = 0 and title_sim < 0.2 then 'other_words'
    else 'partial' end;
analyze probe_vec.test; analyze probe_vec.nm; analyze probe_vec.doc;

\echo === buckets
select bucket, count(*) from probe_vec.test group by 1 order by 1;
\echo === examples
select bucket, query, title from (
    select *, row_number() over (partition by bucket order by test_id) as r from probe_vec.test) s
where r <= 15 order by bucket, r;
\echo === sizes
select relname, pg_size_pretty(pg_total_relation_size(c.oid)) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'probe_vec' and c.relkind = 'r' order by 1;
