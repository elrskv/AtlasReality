-- Probe 011, step 4: the real cases (names the AI gave in probes 007 and 009) through every method.
--   trgm, fts     - without a model, over the whole base;
--   <tag>         - with a model, over the whole base, exact search (the default HNSW index loses answers);
--   nbr_trgm      - without a model, only among neighbours of the context knowledge, by spelling;
--   nbr_<tag>     - with a model, only among neighbours of the context knowledge.
-- Neighbours: knowledge linked from or to any context knowledge by a candidate link.
-- One-off code. Run: psql ... -v tags=e5s,big -f real_search.sql

\encoding UTF8
\pset footer off
select set_config('probe.tags', :'tags', false);
drop table if exists probe_vec.real_res, probe_vec.real_nbr;
create table probe_vec.real_res (id int, method text, rnk int, knowledge_id int);
create table probe_vec.real_nbr (id int, knowledge_id int, primary key (id, knowledge_id));

insert into probe_vec.real_nbr
select distinct x.id, u.k
from probe_vec.real x cross join lateral (
    select c.to_id as k from draft.candidate c where c.from_id = any (x.ctx)
    union select c.from_id from draft.candidate c where c.to_id = any (x.ctx)) u
join probe_vec.doc d on d.knowledge_id = u.k
where u.k <> all (x.ctx);

set pg_trgm.similarity_threshold = 0.3;
do $$
declare
    x record; q_and tsquery; q_or tsquery; n int; tag text;
begin
    perform set_config('hnsw.ef_search', '100', false);
    for x in select * from probe_vec.real order by id loop
        insert into probe_vec.real_res
        select x.id, 'trgm', row_number() over (order by sim desc, knowledge_id), knowledge_id from (
            select knowledge_id, max(similarity(norm, x.qnorm)) as sim
            from probe_vec.nm where norm % x.qnorm and norm <> x.qnorm group by knowledge_id
            order by sim desc, knowledge_id limit 10) s;

        q_and := plainto_tsquery('russian', x.said);
        q_or := replace(q_and::text, '&', '|')::tsquery;
        insert into probe_vec.real_res
        select x.id, 'fts', row_number() over (order by r desc, knowledge_id), knowledge_id from (
            select knowledge_id, ts_rank('{0.1, 0.2, 0.4, 1.0}', tsv, q_and, 1) as r
            from probe_vec.doc where tsv @@ q_and order by r desc, knowledge_id limit 10) s;
        get diagnostics n = row_count;
        if n < 10 and q_or::text <> q_and::text then
            insert into probe_vec.real_res
            select x.id, 'fts', n + row_number() over (order by r desc, knowledge_id), knowledge_id from (
                select knowledge_id, ts_rank('{0.1, 0.2, 0.4, 1.0}', tsv, q_or, 1) as r
                from probe_vec.doc where tsv @@ q_or and not tsv @@ q_and order by r desc, knowledge_id limit 10 - n) s;
        end if;

        insert into probe_vec.real_res
        select x.id, 'nbr_trgm', row_number() over (order by sim desc, knowledge_id), knowledge_id from (
            select b.knowledge_id, max(similarity(m.norm, x.qnorm)) as sim
            from probe_vec.real_nbr b join probe_vec.nm m using (knowledge_id)
            where b.id = x.id and m.norm <> x.qnorm group by b.knowledge_id
            having max(similarity(m.norm, x.qnorm)) > 0 order by sim desc, knowledge_id limit 10) s;

        foreach tag in array string_to_array(current_setting('probe.tags'), ',') loop
            execute format($q$insert into probe_vec.real_res
                select $1, %L, row_number() over (order by dist, id), id from (
                    select d.id, d.v <=> q.v as dist from probe_vec.qr_%s q, probe_vec.d_%s d
                    where q.id = $1 order by (d.v <=> (select v from probe_vec.qr_%s where id = $1)) + 0 limit 10) s$q$,
                tag, tag, tag, tag) using x.id;
            execute format($q$insert into probe_vec.real_res
                select $1, %L, row_number() over (order by dist, id), id from (
                    select d.id, d.v <=> q.v as dist
                    from probe_vec.qr_%s q, probe_vec.real_nbr b join probe_vec.d_%s d on d.id = b.knowledge_id
                    where q.id = $1 and b.id = $1 order by dist limit 10) s$q$,
                'nbr_' || tag, tag, tag) using x.id;
        end loop;
    end loop;
end $$;

\echo === known answer: place of the right knowledge by method (empty = not in the first 10)
select x.id, x.said, d.title as target,
       (select count(*) from probe_vec.real_nbr b where b.id = x.id) as neighbours,
       exists (select 1 from probe_vec.real_nbr b where b.id = x.id and b.knowledge_id = x.target_id) as among_nbr,
       (select string_agg(m.method || '=' || coalesce(
            (select min(r.rnk)::text from probe_vec.real_res r
             where r.id = x.id and r.method = m.method and r.knowledge_id = x.target_id), '-'), '  ' order by m.method)
        from (select distinct method from probe_vec.real_res) m) as places
from probe_vec.real x join probe_vec.doc d on d.knowledge_id = x.target_id
where x.outcome = 'synonym' order by x.id;

\echo === known answer: how many of the cases each method finds
select m.method, count(*) as cases,
       count(*) filter (where p.rnk = 1) as top1, count(*) filter (where p.rnk <= 5) as top5,
       count(*) filter (where p.rnk <= 10) as top10
from (select distinct method from probe_vec.real_res) m
cross join probe_vec.real x
left join lateral (select min(r.rnk) as rnk from probe_vec.real_res r
                   where r.id = x.id and r.method = m.method and r.knowledge_id = x.target_id) p on true
where x.outcome = 'synonym' group by m.method order by m.method;

\echo === unknown answer: first five of each method
select x.id, x.said, r.method,
       string_agg(d.title, ' | ' order by r.rnk) as first_five
from probe_vec.real x join probe_vec.real_res r on r.id = x.id and r.rnk <= 5
join probe_vec.doc d on d.knowledge_id = r.knowledge_id
where x.outcome <> 'synonym' group by x.id, x.said, r.method order by x.id, r.method;
