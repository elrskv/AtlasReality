-- Probe 012, step 4: why the search of probe 011 misses. Splits the 3000 test names of probe 011 by what kind of
-- name it is and counts the hits in each kind.
--   script of the name: Cyrillic or not (not Cyrillic = a foreign spelling, a Latin species name)
--   for the Cyrillic names that differ in words from the title (763): the judgement of three Sonnet helpers,
--     loaded from /tmp/class_all.tsv: same / part / related / unclear
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f causes.sql

\encoding UTF8
\pset footer off
create schema if not exists probe_names;
drop table if exists probe_names.class;
create table probe_names.class (test_id int primary key, category text, reason text);
\copy probe_names.class from '/tmp/class_all.tsv'

create or replace temp view t as
select x.test_id, x.bucket, x.ru_thing,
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
               and r.rnk <= 5 and r.knowledge_id = x.target_id) as big
from probe_vec.test x left join probe_names.class c using (test_id);

\echo === the test set by kind of name, and what finds it (top 5)
select kind, count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where small) / count(*), 1) as small_model,
       round(100.0 * count(*) filter (where big) / count(*), 1) as large_model,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_or_small,
       round(100.0 * count(*) filter (where words or big) / count(*), 1) as words_or_large,
       round(100.0 * count(*) filter (where words or small or big) / count(*), 1) as all_three,
       count(*) filter (where not words) as words_miss,
       count(*) filter (where not (words or small or big)) as nobody
from t group by rollup (kind) order by kind;

\echo === the same for Russian names of things (not people)
select kind, count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where small) / count(*), 1) as small_model,
       round(100.0 * count(*) filter (where big) / count(*), 1) as large_model,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_or_small,
       round(100.0 * count(*) filter (where words or big) / count(*), 1) as words_or_large,
       count(*) filter (where not words) as words_miss
from t where ru_thing group by rollup (kind) order by kind;

\echo === same knowledge, other words, missed by words: a sample
select x.query, x.title, t.small, t.big from t join probe_vec.test x using (test_id)
where t.kind like '3%' and not t.words order by md5(x.query) limit 45;
