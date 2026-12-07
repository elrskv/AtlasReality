-- Probe 011: the big model looks much worse on the whole base than on the sample. Find out why.
-- 1. Are the vectors of the whole-base run the same as the vectors of the sample run for the same knowledge?
-- 2. Does the HNSW index return what an exact search returns?
-- One-off code.

\encoding UTF8
\pset footer off
\timing on

\echo === 1. same knowledge, two runs: cosine distance between the vectors (0 = identical)
select count(*) as compared,
       round(avg(a.v::halfvec(1024) <=> b.v)::numeric, 4) as avg_dist,
       round(max(a.v::halfvec(1024) <=> b.v)::numeric, 4) as max_dist,
       count(*) filter (where (a.v::halfvec(1024) <=> b.v) > 0.05) as differ
from probe_vec.d_big a join probe_vec.d_bigfull b using (id);

\echo === 2. index against exact search, 30 queries: how many of the exact first 10 the index returns
set hnsw.ef_search = 100;
with q as (select id, v from probe_vec.q_bigfull order by id limit 30),
exact as materialized (
    select q.id as qid, x.id from q cross join lateral (
        select d.id from probe_vec.d_bigfull d order by (d.v <=> q.v) + 0 limit 10) x),
approx as materialized (
    select q.id as qid, x.id from q cross join lateral (
        select d.id from probe_vec.d_bigfull d order by d.v <=> q.v limit 10) x)
select (select count(*) from exact) as exact_rows, (select count(*) from approx) as index_rows,
       (select count(*) from exact e join approx a using (qid, id)) as common;

\echo === 3. the right answer of the first 30 tests: place by exact search
with q as (select t.test_id, t.target_id, t.query, t.title, qq.v from probe_vec.test t join probe_vec.q_bigfull qq on qq.id = t.test_id
           order by t.test_id limit 30)
select q.test_id, q.query, q.title,
       (select count(*) + 1 from probe_vec.d_bigfull d
        where (d.v <=> q.v) < (select dd.v <=> q.v from probe_vec.d_bigfull dd where dd.id = q.target_id)) as exact_place,
       (select min(r.rnk) from probe_vec.res r where r.test_id = q.test_id and r.method = 'bigfull' and r.knowledge_id = q.target_id) as index_place,
       (select min(r.rnk) from probe_vec.res r where r.test_id = q.test_id and r.method = 'big_sub' and r.knowledge_id = q.target_id) as sample_place
from q order by q.test_id;
