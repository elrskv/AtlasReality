-- Probe 013, step 5a: section 3 of measure.sql once more, with both models side by side.
-- Reads schemas draft, probe_wd, probe_vec, probe_names; writes temporary tables only.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f measure_models.sql

\encoding UTF8
\pset footer off
set work_mem = '512MB';
create or replace function pg_temp.nrm(text) returns text language sql immutable as
$$ select lower(replace(replace(btrim($1), 'ё', 'е'), 'Ё', 'Е')) $$;

create temp table tgt as
select distinct x.target_id as knowledge_id, p.item
from probe_vec.test x join draft.article a on a.knowledge_id = x.target_id join probe_wd.page_item p using (wiki_page_id);

create temp table wd_name as
select t.knowledge_id, pg_temp.nrm(s.alias) as norm from tgt t join probe_wd.alias s on s.item = t.item
union select t.knowledge_id, pg_temp.nrm(l.label) from tgt t join probe_wd.label l on l.item = t.item;

create temp table t as
select x.test_id,
       case when x.bucket = 'spelling' then '1 spelling differs'
            when not (x.query ~ '[а-яА-ЯёЁ]' and x.query !~ '[a-zA-Z]') then '2 not in Cyrillic'
            when c.category = 'same' then '3 same knowledge, other words'
            when c.category = 'part' then '4 a part of the article''s subject'
            when c.category = 'related' then '5 a different, related thing'
            else '6 unclear' end as kind,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method in ('trgm', 'fts') and r.rnk <= 5 and r.knowledge_id = x.target_id) as words,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'e5s_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as small,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'bigfull_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as big,
       exists (select 1 from wd_name w where w.norm = pg_temp.nrm(x.query) and w.knowledge_id = x.target_id) as wd
from probe_vec.test x left join probe_names.class c using (test_id);

\echo === 3 (both models). the test set of names: share found, percent
select kind, count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where small) / count(*), 1) as small,
       round(100.0 * count(*) filter (where big) / count(*), 1) as large,
       round(100.0 * count(*) filter (where wd) / count(*), 1) as wikidata,
       round(100.0 * count(*) filter (where words or wd) / count(*), 1) as words_wd,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_small,
       round(100.0 * count(*) filter (where words or big) / count(*), 1) as words_large,
       round(100.0 * count(*) filter (where words or small or wd) / count(*), 1) as words_small_wd,
       round(100.0 * count(*) filter (where words or big or wd) / count(*), 1) as words_large_wd,
       round(100.0 * count(*) filter (where words or small or big or wd) / count(*), 1) as all_four
from t group by rollup (kind) order by kind;
