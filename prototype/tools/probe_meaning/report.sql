-- Probe 011: how often each method puts the right knowledge on the first place, in the top 5, in the top 10.
-- Reads probe_vec.res (test_id, method, rnk, knowledge_id). One-off code.
-- Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f report.sql

\encoding UTF8
\pset footer off

create or replace temp view hit as
select t.test_id, t.bucket, t.ru_thing, m.method,
       (select min(r.rnk) from probe_vec.res r
        where r.test_id = t.test_id and r.method = m.method and r.knowledge_id = t.target_id) as rnk
from probe_vec.test t cross join (select distinct method from probe_vec.res) m;

\echo === all redirects, by bucket
select bucket, count(*) filter (where method = (select min(method) from hit)) as tests, method,
       round(100.0 * count(*) filter (where rnk = 1) / count(*), 1) as top1,
       round(100.0 * count(*) filter (where rnk <= 5) / count(*), 1) as top5,
       round(100.0 * count(*) filter (where rnk <= 10) / count(*), 1) as top10
from hit group by bucket, method order by bucket, method;

\echo === Russian name of a thing (not a person), by bucket
select bucket, method, count(*) as tests,
       round(100.0 * count(*) filter (where rnk = 1) / count(*), 1) as top1,
       round(100.0 * count(*) filter (where rnk <= 5) / count(*), 1) as top5,
       round(100.0 * count(*) filter (where rnk <= 10) / count(*), 1) as top10
from hit where ru_thing group by bucket, method order by bucket, method;

\echo === words against each model: the right knowledge is among the first 5
with w as (
    select m.method as model, h.test_id, h.bucket, h.ru_thing,
           coalesce(bool_or(h.rnk <= 5) filter (where h.method in ('trgm', 'fts')), false) as words,
           coalesce(bool_or(h.rnk <= 5) filter (where h.method = m.method), false) as model_hit
    from hit h cross join (select distinct method from hit where method not in ('trgm', 'fts')) m
    where h.method in ('trgm', 'fts', m.method)
    group by 1, 2, 3, 4)
select model, bucket, ru_thing, count(*) as tests,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words_top5,
       round(100.0 * count(*) filter (where model_hit) / count(*), 1) as model_top5,
       round(100.0 * count(*) filter (where words or model_hit) / count(*), 1) as either_top5,
       count(*) filter (where model_hit and not words) as only_model,
       count(*) filter (where words and not model_hit) as only_words,
       count(*) filter (where not words and not model_hit) as nobody
from w group by model, rollup (bucket, ru_thing) order by 1, 2, 3;
