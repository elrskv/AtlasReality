-- Probe 012, step 2: load what extra_names.py collected and tie it to knowledge.
-- Files are read from /load (data\probe_pg on the host). Everything goes to schema probe_names; nothing else is touched.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f load.sql

\encoding UTF8
\timing on
create schema if not exists probe_names;
drop table if exists probe_names.anchor_raw, probe_names.bold_raw, probe_names.section_redirect,
                     probe_names.owner, probe_names.anchor, probe_names.bold;

create unlogged table probe_names.anchor_raw (target text, anchor text, n int);
copy probe_names.anchor_raw from '/load/anchors.tsv';
create unlogged table probe_names.bold_raw (wiki_page_id int, term text);
copy probe_names.bold_raw from '/load/bold.tsv';
create unlogged table probe_names.section_redirect (title text, target text, section text);
copy probe_names.section_redirect from '/load/section_redirects.tsv';

-- a title or a redirect that leads to exactly one record
create unlogged table probe_names.owner as
select norm, min(knowledge_id) as knowledge_id from draft.name group by norm having count(distinct knowledge_id) = 1;
create index on probe_names.owner (norm);
analyze probe_names.owner;

-- link text -> knowledge: how many times articles call this knowledge by this text
set work_mem = '1GB';
create unlogged table probe_names.anchor as
select o.knowledge_id, atlas.norm(r.anchor) as norm, sum(r.n)::int as n
from probe_names.anchor_raw r
join probe_names.owner o on o.norm = atlas.norm(r.target)
join draft.article a on a.knowledge_id = o.knowledge_id and a.record_kind = 0
where length(atlas.norm(r.anchor)) >= 2
group by 1, 2;
alter table probe_names.anchor add column known boolean;
update probe_names.anchor x set known = exists (
    select 1 from draft.name m where m.knowledge_id = x.knowledge_id and m.norm = x.norm);
create index on probe_names.anchor (norm);
create index on probe_names.anchor (knowledge_id);

create unlogged table probe_names.bold as
select x.knowledge_id, x.norm,
       exists (select 1 from draft.name m where m.knowledge_id = x.knowledge_id and m.norm = x.norm) as known
from (select distinct a.knowledge_id, atlas.norm(b.term) as norm
      from probe_names.bold_raw b join draft.article a using (wiki_page_id)
      where a.record_kind = 0 and length(atlas.norm(b.term)) >= 2) x;
create index on probe_names.bold (norm);
analyze probe_names.anchor;
analyze probe_names.bold;

\echo === what was loaded
select (select count(*) from probe_names.anchor_raw) as anchor_lines,
       (select sum(n) from probe_names.anchor_raw) as links_with_own_text,
       (select count(*) from probe_names.anchor) as knowledge_text_pairs,
       (select count(*) from probe_names.bold) as bold_terms,
       (select count(*) from probe_names.section_redirect) as section_redirects;
select pg_size_pretty(sum(pg_total_relation_size(c.oid))) as schema_size
from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'probe_names' and c.relkind = 'r';
