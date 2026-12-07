-- Probe 013, step 2: tie the records of the draft to Wikidata identifiers.
-- Reads /load/page_wikidata.tsv (data\probe_pg on the host). Everything goes to schema probe_wd; nothing else is touched.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f load_page_props.sql

\encoding UTF8
\pset footer off
create schema if not exists probe_wd;
drop table if exists probe_wd.page_item;
create unlogged table probe_wd.page_item (wiki_page_id int primary key, item bigint not null);
copy probe_wd.page_item from '/load/page_wikidata.tsv';
create index on probe_wd.page_item (item);
analyze probe_wd.page_item;

\echo === records of the draft with a Wikidata identifier, by kind of record
select a.record_kind, count(*) as records, count(p.item) as with_item,
       round(100.0 * count(p.item) / count(*), 2) as pct
from draft.article a left join probe_wd.page_item p using (wiki_page_id)
group by rollup (a.record_kind) order by a.record_kind;

\echo === one Wikidata item for several records of the draft
select count(*) as items_with_several_records from (
    select p.item from draft.article a join probe_wd.page_item p using (wiki_page_id) group by p.item having count(*) > 1) x;

\echo === articles without an item: a sample
select a.title, a.text_bytes from draft.article a left join probe_wd.page_item p using (wiki_page_id)
where a.record_kind = 0 and p.item is null order by md5(a.title) limit 25;

\echo === articles without an item, by size of text
select width_bucket(a.text_bytes, array[1000, 3000, 10000, 30000]) as size_bucket, count(*) as articles,
       count(*) filter (where p.item is null) as without_item
from draft.article a left join probe_wd.page_item p using (wiki_page_id) where a.record_kind = 0 group by 1 order by 1;
