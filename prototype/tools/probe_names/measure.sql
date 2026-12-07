-- Probe 012, step 3: what the names thrown away by the parsing are worth.
-- Uses the test set and the results of probe 011 (probe_vec.test, probe_vec.res, probe_vec.real).
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f measure.sql

\encoding UTF8
\pset footer off

\echo === 1. how many names the parsing dropped
select 'link text'  as source, count(*) as pairs, count(*) filter (where not known) as not_in_registry,
       count(*) filter (where not known and n >= 2) as used_twice, count(*) filter (where not known and n >= 5) as used_5_times,
       count(distinct knowledge_id) filter (where not known and n >= 2) as knowledge_gaining_a_name
from probe_names.anchor
union all
select 'bold term', count(*), count(*) filter (where not known), null, null, count(distinct knowledge_id) filter (where not known)
from probe_names.bold;

\echo === 2. the 3000 hidden redirects of probe 011: is the hidden name among the link texts or bold terms of its article
drop table if exists probe_names.test_anchor;
create table probe_names.test_anchor as
select t.test_id, a.knowledge_id, a.n,
       row_number() over (partition by t.test_id order by a.n desc, a.knowledge_id)::int as rnk
from probe_vec.test t join probe_names.anchor a on a.norm = t.qnorm;
drop table if exists probe_names.test_bold;
create table probe_names.test_bold as
select t.test_id, b.knowledge_id, count(*) over (partition by t.test_id)::int as rivals
from probe_vec.test t join probe_names.bold b on b.norm = t.qnorm;

create or replace temp view found as
select t.test_id, t.bucket, t.ru_thing,
       exists (select 1 from probe_vec.res r where r.test_id = t.test_id and r.method in ('trgm', 'fts')
               and r.rnk <= 5 and r.knowledge_id = t.target_id) as words,
       exists (select 1 from probe_vec.res r where r.test_id = t.test_id and r.method = 'e5s_x'
               and r.rnk <= 5 and r.knowledge_id = t.target_id) as model,
       exists (select 1 from probe_names.test_anchor a where a.test_id = t.test_id and a.knowledge_id = t.target_id) as anchor_any,
       exists (select 1 from probe_names.test_anchor a where a.test_id = t.test_id and a.knowledge_id = t.target_id and a.rnk = 1) as anchor_top1,
       exists (select 1 from probe_names.test_anchor a where a.test_id = t.test_id and a.knowledge_id = t.target_id and a.rnk <= 5) as anchor_top5,
       exists (select 1 from probe_names.test_bold b where b.test_id = t.test_id and b.knowledge_id = t.target_id and b.rivals <= 5) as bold_top5
from probe_vec.test t;

select bucket, count(*) as tests,
       round(100.0 * count(*) filter (where anchor_top1) / count(*), 1) as anchor_top1,
       round(100.0 * count(*) filter (where anchor_top5) / count(*), 1) as anchor_top5,
       round(100.0 * count(*) filter (where bold_top5) / count(*), 1) as bold_top5,
       round(100.0 * count(*) filter (where anchor_top5 or bold_top5) / count(*), 1) as extra_names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where words or anchor_top5 or bold_top5) / count(*), 1) as words_and_extra,
       round(100.0 * count(*) filter (where words or model) / count(*), 1) as words_and_model,
       round(100.0 * count(*) filter (where words or model or anchor_top5 or bold_top5) / count(*), 1) as all_three
from found group by rollup (bucket) order by bucket;

\echo === the same, Russian name of a thing (not a person)
select bucket, count(*) as tests,
       round(100.0 * count(*) filter (where anchor_top5) / count(*), 1) as anchor_top5,
       round(100.0 * count(*) filter (where bold_top5) / count(*), 1) as bold_top5,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where words or anchor_top5 or bold_top5) / count(*), 1) as words_and_extra,
       round(100.0 * count(*) filter (where words or model) / count(*), 1) as words_and_model,
       round(100.0 * count(*) filter (where words or model or anchor_top5 or bold_top5) / count(*), 1) as all_three
from found where ru_thing group by rollup (bucket) order by bucket;

\echo === 3. how unambiguous a link text is: share of its uses that go to the most frequent target
with a as (
    select norm, sum(n) as uses, max(n) as top, count(*) as targets from probe_names.anchor group by norm having sum(n) >= 3)
select count(*) as texts_used_3_times,
       round(100.0 * count(*) filter (where targets = 1) / count(*), 1) as one_target,
       round(100.0 * count(*) filter (where top >= 0.8 * uses) / count(*), 1) as top_target_has_80,
       round(100.0 * count(*) filter (where top < 0.5 * uses) / count(*), 1) as top_target_below_half
from a;

\echo === 4. the 23 real cases of probe 011: what the link texts and bold terms say
select x.id, x.said, x.outcome, coalesce(d.title, '') as known_answer,
       coalesce((select string_agg(t.title || ' x' || t.n, ' | ' order by t.n desc)
                 from (select a2.title, a.n from probe_names.anchor a join draft.article a2 using (knowledge_id)
                       where a.norm = x.qnorm order by a.n desc limit 4) t), '-') as by_link_text,
       coalesce((select string_agg(a2.title, ' | ')
                 from (select knowledge_id from probe_names.bold b where b.norm = x.qnorm limit 4) b
                 join draft.article a2 using (knowledge_id)), '-') as by_bold
from probe_vec.real x left join draft.article d on d.knowledge_id = x.target_id
order by x.id;

\echo === 5. redirects that lead to a section of an article
select (select count(*) from probe_names.section_redirect) as section_redirects,
       (select count(*) from draft.name where source = 2) as redirects_in_registry,
       (select count(*) from probe_names.section_redirect s
        where exists (select 1 from draft.name m where m.source = 2 and m.norm = atlas.norm(s.title))) as of_them_in_registry_as_synonyms;
select title, target, section from probe_names.section_redirect
where length(title) between 8 and 40 and title ~ '^[А-Я][а-я]+ [а-я]+' order by md5(title) limit 20;
