-- How deep can PostgreSQL walk the candidate graph at interactive speed?
-- Measures (1) how many knowledge rows are reachable in 1..4 hops and (2) a shortest path between two
-- knowledge rows by bidirectional breadth-first search. One-off measurement for analysis 02.
--
-- Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f deep_walk.sql

\encoding UTF8
\timing on
select distinct knowledge_id as a from atlas.name_lookup where norm = atlas.norm('Энтропия') limit 1 \gset
select distinct knowledge_id as b from atlas.name_lookup where norm = atlas.norm('Рифмованная проза') limit 1 \gset
select distinct knowledge_id as c from atlas.name_lookup where norm = atlas.norm('Байкал') limit 1 \gset

\echo === reach from one knowledge, outgoing candidates only
select count(*) as hop1 from draft.candidate where from_id = :a;
select count(distinct c2.to_id) as hop2 from draft.candidate c1 join draft.candidate c2 on c2.from_id = c1.to_id where c1.from_id = :a;
select count(distinct c3.to_id) as hop3 from draft.candidate c1 join draft.candidate c2 on c2.from_id = c1.to_id
    join draft.candidate c3 on c3.from_id = c2.to_id where c1.from_id = :a;
with h2 as (select distinct c2.to_id as id from draft.candidate c1 join draft.candidate c2 on c2.from_id = c1.to_id where c1.from_id = :a),
     h3 as (select distinct c.to_id as id from h2 join draft.candidate c on c.from_id = h2.id)
select count(distinct c.to_id) as hop4 from h3 join draft.candidate c on c.from_id = h3.id;

-- Bidirectional BFS: grow the smaller frontier until the two sides meet. Returns the path length.
create or replace function pg_temp.path_len(p_from integer, p_to integer, p_max integer default 8) returns integer
language plpgsql as $$
declare
    depth integer := 0;
    n_f integer; n_b integer;
begin
    create temp table if not exists seen_f (id integer primary key) on commit drop;
    create temp table if not exists seen_b (id integer primary key) on commit drop;
    create temp table if not exists front_f (id integer primary key) on commit drop;
    create temp table if not exists front_b (id integer primary key) on commit drop;
    truncate seen_f, seen_b, front_f, front_b;
    insert into seen_f values (p_from); insert into front_f values (p_from);
    insert into seen_b values (p_to);   insert into front_b values (p_to);
    if p_from = p_to then return 0; end if;
    while depth < p_max loop
        select count(*) into n_f from front_f;
        select count(*) into n_b from front_b;
        if n_f = 0 or n_b = 0 then return null; end if;
        depth := depth + 1;
        if n_f <= n_b then
            create temp table nxt on commit drop as
                select distinct c.to_id as id from front_f f join draft.candidate c on c.from_id = f.id
                where not exists (select 1 from seen_f s where s.id = c.to_id);
            truncate front_f; insert into front_f select id from nxt; insert into seen_f select id from nxt; drop table nxt;
            if exists (select 1 from front_f f join seen_b s using (id)) then return depth; end if;
        else
            create temp table nxt on commit drop as
                select distinct c.from_id as id from front_b f join draft.candidate c on c.to_id = f.id
                where not exists (select 1 from seen_b s where s.id = c.from_id);
            truncate front_b; insert into front_b select id from nxt; insert into seen_b select id from nxt; drop table nxt;
            if exists (select 1 from front_b f join seen_f s using (id)) then return depth; end if;
        end if;
    end loop;
    return null;
end $$;

\echo === shortest path length, bidirectional BFS
begin; select pg_temp.path_len(:a, :b) as entropy_to_rhymed_prose; select (select count(*) from seen_f) as seen_forward, (select count(*) from seen_b) as seen_backward; commit;
begin; select pg_temp.path_len(:b, :c) as rhymed_prose_to_baikal; select (select count(*) from seen_f) as seen_forward, (select count(*) from seen_b) as seen_backward; commit;
begin; select pg_temp.path_len(:c, :a) as baikal_to_entropy; select (select count(*) from seen_f) as seen_forward, (select count(*) from seen_b) as seen_backward; commit;
