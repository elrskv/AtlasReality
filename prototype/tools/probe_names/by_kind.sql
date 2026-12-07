-- Probe 012, step 5: the dropped names against the kinds of test names (causes.sql) and both models.
-- Needs probe_names.class (causes.sql) and probe_names.test_anchor / test_bold (measure.sql).
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f by_kind.sql

\encoding UTF8
\pset footer off

create or replace temp view t as
select x.test_id, x.ru_thing,
       case when x.bucket = 'spelling' then '1 spelling differs'
            when not (x.query ~ '[а-яА-ЯёЁ]' and x.query !~ '[a-zA-Z]') then '2 not in Cyrillic'
            when c.category = 'same' then '3 same knowledge, other words'
            when c.category = 'part' then '4 a part of the article''s subject'
            when c.category = 'related' then '5 a different, related thing'
            else '6 unclear' end as kind,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method in ('trgm', 'fts')
               and r.rnk <= 5 and r.knowledge_id = x.target_id) as words,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'e5s_x'
               and r.rnk <= 5 and r.knowledge_id = x.target_id) as small,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'bigfull_x'
               and r.rnk <= 5 and r.knowledge_id = x.target_id) as big,
       exists (select 1 from probe_names.test_anchor a where a.test_id = x.test_id and a.knowledge_id = x.target_id and a.rnk = 1) as link1,
       exists (select 1 from probe_names.test_anchor a where a.test_id = x.test_id and a.knowledge_id = x.target_id and a.rnk <= 5) as link5,
       exists (select 1 from probe_names.test_bold b where b.test_id = x.test_id and b.knowledge_id = x.target_id and b.rivals <= 5) as bold5
from probe_vec.test x left join probe_names.class c using (test_id);

\echo === by kind of name: dropped names alone and together with the search (top 5)
select kind, count(*) as names,
       round(100.0 * count(*) filter (where link5) / count(*), 1) as link_text,
       round(100.0 * count(*) filter (where bold5) / count(*), 1) as bold,
       round(100.0 * count(*) filter (where link5 or bold5) / count(*), 1) as dropped,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where words or link5 or bold5) / count(*), 1) as words_dropped,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_small,
       round(100.0 * count(*) filter (where words or big) / count(*), 1) as words_large,
       round(100.0 * count(*) filter (where words or small or link5 or bold5) / count(*), 1) as words_small_dropped,
       round(100.0 * count(*) filter (where words or big or link5 or bold5) / count(*), 1) as words_large_dropped,
       round(100.0 * count(*) filter (where words or small or big or link5 or bold5) / count(*), 1) as everything
from t group by rollup (kind) order by kind;

\echo === the misses: how many of them the dropped names cover
select kind,
       count(*) filter (where not words) as words_miss,
       count(*) filter (where not words and (link5 or bold5)) as covered_by_dropped,
       count(*) filter (where not words and small) as covered_by_small,
       count(*) filter (where not words and big) as covered_by_large,
       count(*) filter (where not (words or small or big)) as nobody,
       count(*) filter (where not (words or small or big) and (link5 or bold5)) as nobody_covered_by_dropped,
       count(*) filter (where not (words or small or big or link5 or bold5)) as still_nobody
from t group by rollup (kind) order by kind;

\echo === the same two tables for names of the same knowledge only (kinds 1 and 3)
select count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where small) / count(*), 1) as small,
       round(100.0 * count(*) filter (where big) / count(*), 1) as large,
       round(100.0 * count(*) filter (where words or link5 or bold5) / count(*), 1) as words_dropped,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_small,
       round(100.0 * count(*) filter (where words or big) / count(*), 1) as words_large,
       round(100.0 * count(*) filter (where words or small or link5 or bold5) / count(*), 1) as words_small_dropped,
       round(100.0 * count(*) filter (where words or big or link5 or bold5) / count(*), 1) as words_large_dropped
from t where kind like '1%' or kind like '3%';

\echo === exact answer: the dropped name alone names the right knowledge first
select kind, count(*) as names,
       round(100.0 * count(*) filter (where link1) / count(*), 1) as link_text_first,
       count(*) filter (where link1 and not words) as first_and_words_miss
from t group by rollup (kind) order by kind;

\echo === a sample of link texts that are not in the registry (used at least twice)
select a.norm as link_text, d.title, a.n from probe_names.anchor a join draft.article d using (knowledge_id)
where not a.known and a.n >= 2 order by md5(a.norm || d.title) limit 60;

\echo === a sample of link texts that are not in the registry (used at least five times)
select a.norm as link_text, d.title, a.n from probe_names.anchor a join draft.article d using (knowledge_id)
where not a.known and a.n >= 5 order by md5(d.title || a.norm) limit 40;

\echo === a sample of bold terms that are not in the registry
select b.norm as bold_term, d.title from probe_names.bold b join draft.article d using (knowledge_id)
where not b.known order by md5(b.norm || d.title) limit 60;
