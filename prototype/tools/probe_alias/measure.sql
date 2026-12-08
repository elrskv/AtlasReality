-- Probe 019, step 3: what the added aliases give - the test set of names of probes 011 and 012, the search of the service, samples.
-- Reads draft, probe_alias.decided, probe_wd, probe_vec, probe_names; writes temporary tables only.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f measure.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '512MB';

-- The names of the test set are real redirects that the tests pretend not to know.
-- So an alias equal to a test name carries the verdict "already a name"; the question here is
-- whether the rule would have added it if the registry had not had it: rules 2, 4 and 5 are applied again by hand.
create temp table t as
select x.test_id, x.query, x.target_id,
       case when x.bucket = 'spelling' then '1 spelling differs'
            when not (x.query ~ '[а-яА-ЯёЁ]' and x.query !~ '[a-zA-Z]') then '2 not in Cyrillic'
            when c.category = 'same' then '3 same knowledge, other words'
            when c.category = 'part' then '4 a part of the article''s subject'
            when c.category = 'related' then '5 a different, related thing'
            else '6 unclear' end as kind,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method in ('trgm', 'fts') and r.rnk <= 5 and r.knowledge_id = x.target_id) as words,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'e5s_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as small,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'bigfull_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as big,
       exists (select 1 from probe_alias.decided d where d.knowledge_id = x.target_id and d.norm = atlas.norm(x.query)) as wd_all,
       exists (select 1 from probe_alias.decided d where d.knowledge_id = x.target_id and d.norm = atlas.norm(x.query)
                 and d.record_kind <> 1 and d.norm ~ '[[:alpha:]]' and length(d.norm) >= 3
                 and not exists (select 1 from draft.name n join draft.article a using (knowledge_id)
                                 where n.norm = d.norm and n.source in (1, 2) and n.knowledge_id <> d.knowledge_id and (a.record_kind = 1 or n.is_main))) as wd_rule,
       exists (select 1 from draft.name n where n.norm = atlas.norm(x.query) and n.knowledge_id <> x.target_id) as rival_in_registry
from probe_vec.test x left join probe_names.class c using (test_id);

\echo === the test set of names: all aliases of Wikidata against the aliases the rule lets through
select kind, count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_small,
       round(100.0 * count(*) filter (where wd_all) / count(*), 1) as all_aliases,
       round(100.0 * count(*) filter (where wd_rule) / count(*), 1) as rule_aliases,
       round(100.0 * count(*) filter (where words or small or wd_all) / count(*), 1) as words_small_all_aliases,
       round(100.0 * count(*) filter (where words or small or wd_rule) / count(*), 1) as words_small_rule_aliases,
       round(100.0 * count(*) filter (where words or small or big or wd_rule) / count(*), 1) as words_both_models_rule_aliases,
       count(*) filter (where wd_all and not wd_rule) as held_back_by_the_rule
from t group by rollup (kind) order by kind;

\echo === test names the rule holds back: why (sample)
select t.query, a.title as target,
       (select string_agg(distinct b.title || case when b.record_kind = 1 then ' [disambiguation]' else '' end, '; ')
        from draft.name n join draft.article b using (knowledge_id) where n.norm = atlas.norm(t.query) and n.knowledge_id <> t.target_id and n.source in (1, 2)) as the_name_also_belongs_to
from t join draft.article a on a.knowledge_id = t.target_id where t.wd_all and not t.wd_rule order by md5(t.query) limit 15;

\echo === the Russian labels of Wikidata, not taken by this probe: how many differ from every name of the article
select count(*) as labels,
       count(*) filter (where not exists (select 1 from draft.name n where n.knowledge_id = a.knowledge_id and n.norm = atlas.norm(l.label))) as not_a_name_of_the_article
from draft.article a join probe_wd.page_item p using (wiki_page_id) join probe_wd.label l on l.item = p.item where a.record_kind <> 1;

\echo === the search of the service by the beginning of a name (Queries.cs, Search)
prepare search(text) as
select k.id, k.title, min(n.name) filter (where n.norm <> atlas.norm(k.title)) as matched
from atlas.name_lookup n join atlas.knowledge k on k.id = n.knowledge_id left join draft.article a on a.knowledge_id = k.id
where n.norm like replace(replace(atlas.norm($1), '%', ''), '_', ' ') || '%' and coalesce(a.record_kind, 0) in (0, 4)
group by k.id, k.title, a.text_bytes
order by (min(length(n.norm)) > length($1) + 3), coalesce(a.text_bytes, 0) desc limit 15;
explain (analyze, costs off, buffers off, summary on) execute search('метод гер');
execute search('метод гер');

\pset format unaligned
\pset fieldsep ' | '
\pset tuples_only on
\echo === samples of the added names: the only owner (alias | article)
select d.name, a.title from probe_alias.decided d join draft.article a using (knowledge_id)
where d.verdict = 'added' and not d.rival_redirect and d.carriers = 1 and d.norm ~ '[а-я]' order by md5(d.norm || a.title) limit 40;
\echo === samples of the added names: also a redirect to another article (alias | article with the alias | where the redirect leads)
select d.name, a.title, (select string_agg(distinct b.title, '; ') from draft.name n join draft.article b using (knowledge_id)
                         where n.norm = d.norm and n.knowledge_id <> d.knowledge_id and n.source = 2)
from probe_alias.decided d join draft.article a using (knowledge_id)
where d.verdict = 'added' and d.rival_redirect order by md5(d.norm || a.title) limit 30;
\echo === samples of the added names: an alias of several articles
select d.name, string_agg(a.title, '; ') from probe_alias.decided d join draft.article a using (knowledge_id)
where d.verdict = 'added' and not d.rival_redirect and d.carriers > 1 group by d.norm, d.name order by md5(d.norm) limit 20;
\echo === samples of the dropped: carried by more than five articles
select d.norm, count(*) from probe_alias.decided d where d.verdict like '6%' group by 1 order by 2 desc limit 15;
\echo === samples of the dropped: no letters or shorter than three characters
select d.name, a.title from probe_alias.decided d join draft.article a using (knowledge_id) where d.verdict like '2%' order by md5(d.norm || a.title) limit 25;
