-- Probe 012, step 6: how exact a dropped name is as an answer, and section redirects inside the test set.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f precision.sql

\encoding UTF8
\pset footer off

\echo === when the hidden name occurs as a link text at all: is its most frequent target the right knowledge
with m as (
    select t.test_id, t.target_id,
           (select a.knowledge_id from probe_names.test_anchor a where a.test_id = t.test_id and a.rnk = 1) as top,
           (select sum(a.n) from probe_names.test_anchor a where a.test_id = t.test_id) as uses
    from probe_vec.test t)
select count(*) as tests, count(top) as name_is_a_link_text,
       count(*) filter (where top = target_id) as top_target_right,
       round(100.0 * count(*) filter (where top = target_id) / nullif(count(top), 0), 1) as right_pct,
       count(*) filter (where uses >= 3) as used_3_times,
       round(100.0 * count(*) filter (where top = target_id and uses >= 3) / nullif(count(*) filter (where uses >= 3), 0), 1) as right_pct_3
from m;

\echo === the same for bold terms: the term is bold in exactly one article
with m as (
    select t.test_id, t.target_id, min(b.rivals) as rivals, bool_or(b.knowledge_id = t.target_id) as hit
    from probe_vec.test t join probe_names.test_bold b using (test_id) group by 1, 2)
select count(*) as name_is_a_bold_term, count(*) filter (where rivals = 1) as bold_in_one_article,
       count(*) filter (where rivals = 1 and hit) as and_it_is_right,
       count(*) filter (where hit) as right_among_all from m;

\echo === section redirects inside the test set, by kind of name
select case when x.bucket = 'spelling' then '1 spelling differs'
            when not (x.query ~ '[а-яА-ЯёЁ]' and x.query !~ '[a-zA-Z]') then '2 not in Cyrillic'
            when c.category = 'same' then '3 same knowledge, other words'
            when c.category = 'part' then '4 a part of the article''s subject'
            when c.category = 'related' then '5 a different, related thing'
            else '6 unclear' end as kind,
       count(*) as names,
       count(*) filter (where exists (select 1 from probe_names.section_redirect s where atlas.norm(s.title) = x.qnorm)) as section_redirects
from probe_vec.test x left join probe_names.class c using (test_id) group by rollup (1) order by 1;

\echo === knowledge and names: what the registry would gain
select (select count(*) from draft.article where record_kind = 0) as articles,
       (select count(distinct knowledge_id) from probe_names.anchor) as with_a_link_text,
       (select count(distinct knowledge_id) from probe_names.anchor where not known and n >= 5) as gaining_from_link_text_5,
       (select count(distinct knowledge_id) from probe_names.bold) as with_a_bold_term,
       (select count(distinct knowledge_id) from probe_names.bold where not known) as gaining_from_bold;

\echo === bold terms not in the registry: is the term the title without its bracket
select count(*) as bold_not_in_registry,
       count(*) filter (where atlas.norm(regexp_replace(d.title, '\s*\([^()]*\)$', '')) = b.norm and d.title ~ '\(') as title_without_bracket,
       count(*) filter (where d.title ~ '^[^,()]+, [^,()]+') as article_titled_surname_comma_name
from probe_names.bold b join draft.article d using (knowledge_id) where not b.known;
