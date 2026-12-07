-- Probe 011: how much of the exact answer the HNSW index returns, for both models and several
-- values of hnsw.ef_search. 60 queries; the exact first 10 are computed once by a full scan.
-- One-off code.

\encoding UTF8
\pset footer off
\timing on

-- pass -v skip_exact=1 to reuse the exact answers of an earlier run
\if :{?skip_exact}
\else
drop table if exists probe_vec.exact10;
create table probe_vec.exact10 (model text, qid int, id int);
insert into probe_vec.exact10
select 'bigfull', q.id, x.id from (select id, v from probe_vec.q_bigfull where id % 50 = 1) q
cross join lateral (select d.id from probe_vec.d_bigfull d order by (d.v <=> q.v) + 0 limit 10) x;
insert into probe_vec.exact10
select 'e5s', q.id, x.id from (select id, v from probe_vec.q_e5s where id % 50 = 1) q
cross join lateral (select d.id from probe_vec.d_e5s d order by (d.v <=> q.v) + 0 limit 10) x;
\endif

create or replace function pg_temp.recall(p_model text, p_ef int) returns table (model text, ef int, recall numeric, ms numeric)
language plpgsql as $$
declare q record; t0 timestamptz := clock_timestamp(); hits int := 0; total int := 0; n int;
    vtype text := case when p_model = 'e5s' then 'vector' else 'halfvec' end;
begin
    perform set_config('hnsw.ef_search', p_ef::text, false);
    for q in execute format('select id, v::text as v from probe_vec.q_%s where id %% 50 = 1', p_model) loop
        execute format($q$select count(*) from (select d.id from probe_vec.d_%s d order by d.v <=> $1::%s limit 10) a
                          join probe_vec.exact10 e on e.id = a.id and e.qid = $2 and e.model = $3$q$, p_model, vtype)
            into n using q.v, q.id, p_model;
        hits := hits + n; total := total + 10;
    end loop;
    return query select p_model, p_ef, round(100.0 * hits / total, 1),
                        round((extract(epoch from clock_timestamp() - t0) * 1000 / (total / 10))::numeric, 1);
end $$;

\echo === share of the exact first 10 that the index returns, and time per query
select * from pg_temp.recall('e5s', 100)
union all select * from pg_temp.recall('e5s', 400)
union all select * from pg_temp.recall('bigfull', 100)
union all select * from pg_temp.recall('bigfull', 400)
union all select * from pg_temp.recall('bigfull', 1000);
