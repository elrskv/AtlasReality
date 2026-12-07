-- Probe 011, step 3: the method with a model. Nearest knowledge by cosine distance between the vector
-- of the query and the vectors of "title. first paragraph".
-- Expects probe_vec.d_<tag> (id, v) and probe_vec.q_<tag> (id, v), filled by embed.py.
--   exact = 0: build an HNSW index and search through it (the whole base). Method name: <tag>.
--   exact = 1: no index, exact search, restricted to probe_vec.sub (a sample for comparing models).
--              Method name: <tag>_sub. If d_<tag> already has an HNSW index, the planner walks the index
--              and filters afterwards, which returns few rows: the e5s_sub run of the probe was spoiled
--              this way (12 ms per query gives it away). "+ 0" below prevents it.
--   exact = 2: no index, exact search over the whole base. Method name: <tag>_x. Slow, so it can be
--              split between sessions: -v parts=10 -v part=0..9 takes the tests with test_id % 10 = part.
-- The default HNSW index turned out to return only about two thirds of the exact answer on this
-- data (check_recall.sql), so the quality of a model is judged by exact = 2.
-- One-off code. Run: psql ... -v tag=e5s -v ops=vector_cosine_ops -v exact=0 -f search_vec.sql

\encoding UTF8
\timing on
\if :{?parts}
\else
\set parts 1
\set part 0
\endif
select set_config('probe.tag', :'tag', false), set_config('probe.exact', :'exact', false),
       set_config('probe.parts', :'parts', false), set_config('probe.part', :'part', false);
\set dtab probe_vec.d_ :tag
\set idx d_ :tag _hnsw

select :exact = 0 as use_index \gset
\if :use_index
set maintenance_work_mem = '6GB';
set max_parallel_maintenance_workers = 0;
\echo === build the index
create index if not exists :idx on :dtab using hnsw (v :ops);
select pg_size_pretty(pg_relation_size(:'dtab')) as table_size,
       pg_size_pretty(pg_total_relation_size(:'dtab') - pg_relation_size(:'dtab')) as indexes_and_toast,
       pg_size_pretty(pg_relation_size('probe_vec.' || :'idx')) as hnsw_index;
\endif

set max_parallel_workers_per_gather = 0;
do $$
declare
    tag text := current_setting('probe.tag');
    mode int := current_setting('probe.exact')::int;
    parts int := current_setting('probe.parts')::int;
    part int := current_setting('probe.part')::int;
    m text := tag || case mode when 0 then '' when 1 then '_sub' else '_x' end;
    t record; t0 timestamptz;
begin
    delete from probe_vec.res r where r.method = m and r.test_id % parts = part;
    delete from probe_vec.timing g where g.method = m and g.test_id % parts = part;
    perform set_config('hnsw.ef_search', '100', false);
    for t in execute format('select id, v from probe_vec.q_%s where id %% %s = %s order by id', tag, parts, part) loop
        t0 := clock_timestamp();
        if mode = 1 then
            execute format($q$insert into probe_vec.res
                select $1, $3, row_number() over (order by dist, id), id from (
                    select d.id, (d.v <=> $2) + 0 as dist from probe_vec.d_%s d join probe_vec.sub s using (id)
                    order by (d.v <=> $2) + 0 limit 10) x$q$, tag) using t.id, t.v, m;
        elsif mode = 2 then
            -- "+ 0" keeps the planner away from the HNSW index
            execute format($q$insert into probe_vec.res
                select $1, $3, row_number() over (order by dist, id), id from (
                    select d.id, (d.v <=> $2) + 0 as dist from probe_vec.d_%s d order by (d.v <=> $2) + 0 limit 10) x$q$, tag)
                using t.id, t.v, m;
        else
            execute format($q$insert into probe_vec.res
                select $1, $3, row_number() over (order by dist, id), id from (
                    select d.id, d.v <=> $2 as dist from probe_vec.d_%s d order by d.v <=> $2 limit 10) x$q$, tag)
                using t.id, t.v, m;
        end if;
        insert into probe_vec.timing values (t.id, m, extract(epoch from clock_timestamp() - t0) * 1000);
    end loop;
end $$;

\echo === time per query, ms
select method, round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as median,
       round(percentile_cont(0.95) within group (order by ms)::numeric, 1) as p95, round(max(ms)::numeric) as max
from probe_vec.timing group by 1 order by 1;
