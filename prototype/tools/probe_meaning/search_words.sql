-- Probe 011, step 2: the method without a model. Two searches built into PostgreSQL:
--   trgm - similar spelling among all names of knowledge (the tested redirect itself is hidden);
--   fts  - words of the query in the title and the first paragraph (Russian stemming).
-- Each search returns up to 10 knowledge rows per test; time per query is recorded.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f search_words.sql

\encoding UTF8
\timing on

-- slice closest to what the AI names: a Russian name of something that is not a person
alter table probe_vec.test add column if not exists ru_thing boolean;
update probe_vec.test set ru_thing =
    qnorm ~ '^[а-яе0-9 .()«»"-]+$' and position(',' in title) = 0 and position(',' in query) = 0;

drop table if exists probe_vec.res, probe_vec.timing;
create table probe_vec.res (test_id int, method text, rnk int, knowledge_id int, primary key (test_id, method, rnk));
create table probe_vec.timing (test_id int, method text, ms real);

set pg_trgm.similarity_threshold = 0.3;

do $$
declare
    t record; t0 timestamptz; q_and tsquery; q_or tsquery; n int;
begin
    for t in select * from probe_vec.test order by test_id loop
        -- similar spelling
        t0 := clock_timestamp();
        insert into probe_vec.res
        select t.test_id, 'trgm', row_number() over (order by sim desc, knowledge_id), knowledge_id from (
            select knowledge_id, max(similarity(norm, t.qnorm)) as sim
            from probe_vec.nm where norm % t.qnorm and norm <> t.qnorm group by knowledge_id
            order by sim desc, knowledge_id limit 10) s;
        insert into probe_vec.timing values (t.test_id, 'trgm', extract(epoch from clock_timestamp() - t0) * 1000);

        -- words: all of them first, then any of them
        t0 := clock_timestamp();
        q_and := plainto_tsquery('russian', t.query);
        if numnode(q_and) > 0 then
            q_or := replace(q_and::text, '&', '|')::tsquery;
            insert into probe_vec.res
            select t.test_id, 'fts', row_number() over (order by r desc, knowledge_id), knowledge_id from (
                select knowledge_id, ts_rank('{0.1, 0.2, 0.4, 1.0}', tsv, q_and, 1) as r
                from probe_vec.doc where tsv @@ q_and order by r desc, knowledge_id limit 10) s;
            get diagnostics n = row_count;
            if n < 10 and q_or::text <> q_and::text then
                insert into probe_vec.res
                select t.test_id, 'fts', n + row_number() over (order by r desc, knowledge_id), knowledge_id from (
                    select knowledge_id, ts_rank('{0.1, 0.2, 0.4, 1.0}', tsv, q_or, 1) as r
                    from probe_vec.doc where tsv @@ q_or and not tsv @@ q_and order by r desc, knowledge_id limit 10 - n) s;
            end if;
        end if;
        insert into probe_vec.timing values (t.test_id, 'fts', extract(epoch from clock_timestamp() - t0) * 1000);
    end loop;
end $$;

\echo === slices
select bucket, ru_thing, count(*) from probe_vec.test group by 1, 2 order by 1, 2;
\echo === time per query, ms
select method, round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as median,
       round(percentile_cont(0.95) within group (order by ms)::numeric, 1) as p95, round(max(ms)::numeric) as max
from probe_vec.timing group by 1 order by 1;
