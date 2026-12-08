-- Probe 020, step 3: the categories written in the text of the articles (probe 006, cats.tsv) as a table.
-- Reads /tmp/cat_pairs.tsv (page id, category); writes probe_areas.cat (knowledge_id, category). One-off code.
\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;
drop table if exists probe_areas.cat;
create temp table raw (wiki_page_id integer, category text);
\copy raw from '/tmp/cat_pairs.tsv'
create unlogged table probe_areas.cat as
select a.knowledge_id, r.category from raw r join draft.article a on a.wiki_page_id = r.wiki_page_id and a.record_kind = 0;
create index on probe_areas.cat (knowledge_id);
create index on probe_areas.cat (category);
analyze probe_areas.cat;
select count(*) as marks, count(distinct knowledge_id) as articles, count(distinct category) as categories from probe_areas.cat;
