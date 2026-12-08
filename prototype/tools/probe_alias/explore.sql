-- Probe 019, step 1: what the Russian aliases of Wikidata are, measured against the registry of names of the draft.
-- Reads draft, probe_wd; writes its own schema probe_alias (working tables, safe to drop). Schema atlas is only read (atlas.norm).
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f explore.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

create schema if not exists probe_alias;
drop table if exists probe_alias.cand;

-- every alias of every article of the draft, in the comparable form of the registry
create unlogged table probe_alias.cand as
select distinct on (a.knowledge_id, atlas.norm(s.alias))
       a.knowledge_id, a.record_kind, btrim(regexp_replace(s.alias, '\s+', ' ', 'g')) as name, atlas.norm(s.alias) as norm
from draft.article a join probe_wd.page_item p using (wiki_page_id) join probe_wd.alias s on s.item = p.item
where atlas.norm(s.alias) <> ''
order by a.knowledge_id, atlas.norm(s.alias), s.alias;
create index on probe_alias.cand (norm);
create index on probe_alias.cand (knowledge_id);
analyze probe_alias.cand;

\echo === aliases by the record kind of the article (0 knowledge, 1 disambiguation, 2 list, 3 date, 4 stub)
select record_kind, count(*) as aliases, count(distinct knowledge_id) as articles from probe_alias.cand group by 1 order by 1;

-- what the registry already says about each alias
alter table probe_alias.cand
  add column own boolean, add column other_title int, add column other_redirect int, add column disamb int, add column sharers int;
update probe_alias.cand c set
  own = exists (select 1 from draft.name n where n.norm = c.norm and n.knowledge_id = c.knowledge_id),
  other_title = (select count(distinct n.knowledge_id) from draft.name n join draft.article a using (knowledge_id)
                 where n.norm = c.norm and n.knowledge_id <> c.knowledge_id and n.is_main and a.record_kind <> 1),
  other_redirect = (select count(distinct n.knowledge_id) from draft.name n join draft.article a using (knowledge_id)
                    where n.norm = c.norm and n.knowledge_id <> c.knowledge_id and not n.is_main and a.record_kind <> 1),
  disamb = (select count(distinct n.knowledge_id) from draft.name n join draft.article a using (knowledge_id)
            where n.norm = c.norm and n.knowledge_id <> c.knowledge_id and a.record_kind = 1);
update probe_alias.cand c set sharers = x.n
from (select norm, count(*) as n from probe_alias.cand group by 1) x where x.norm = c.norm;
analyze probe_alias.cand;

\echo === the aliases against the registry
select count(*) as aliases,
       count(*) filter (where own) as already_a_name_of_it,
       count(*) filter (where not own) as new,
       count(*) filter (where not own and record_kind = 1) as new_on_a_disambiguation_page,
       count(*) filter (where not own and record_kind <> 1 and disamb > 0) as new_name_of_a_disambiguation_page,
       count(*) filter (where not own and record_kind <> 1 and disamb = 0 and other_title > 0) as new_title_of_another,
       count(*) filter (where not own and record_kind <> 1 and disamb = 0 and other_title = 0 and other_redirect > 0) as new_redirect_of_another,
       count(*) filter (where not own and record_kind <> 1 and disamb = 0 and other_title = 0 and other_redirect = 0 and sharers > 1) as new_shared_with_another_alias,
       count(*) filter (where not own and record_kind <> 1 and disamb = 0 and other_title = 0 and other_redirect = 0 and sharers = 1) as new_and_free
from probe_alias.cand;

\echo === new aliases by the shape of the name
select case when norm !~ '[[:alpha:]]' then '1 no letters'
            when length(norm) = 1 then '2 one character'
            when length(norm) = 2 then '3 two characters'
            when norm !~ '[а-я]' then '4 no Cyrillic letters'
            when norm ~ '[a-z]' then '5 Cyrillic and Latin'
            else '6 Cyrillic' end as shape,
       count(*) as new,
       count(*) filter (where disamb > 0) as name_of_disambiguation,
       count(*) filter (where disamb = 0 and other_title > 0) as title_of_another,
       count(*) filter (where disamb = 0 and other_title = 0 and other_redirect > 0) as redirect_of_another,
       count(*) filter (where disamb = 0 and other_title = 0 and other_redirect = 0 and sharers > 1) as shared_alias,
       count(*) filter (where disamb = 0 and other_title = 0 and other_redirect = 0 and sharers = 1) as free
from probe_alias.cand where not own and record_kind <> 1 group by 1 order by 1;

\echo === how many articles share one new alias
select case when sharers = 1 then '1' when sharers = 2 then '2' when sharers <= 5 then '3-5' when sharers <= 20 then '6-20' else '21+' end as articles_per_alias,
       count(distinct norm) as aliases, count(*) as rows
from probe_alias.cand where not own and record_kind <> 1 group by 1 order by 1;

\echo === the most shared new aliases
select norm, count(*) as articles from probe_alias.cand where not own and record_kind <> 1 group by 1 order by 2 desc limit 25;

\pset format unaligned
\pset fieldsep ' | '
\pset tuples_only on
\echo === samples: name of a disambiguation page
select c.name, a.title from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.disamb > 0 order by md5(c.norm || a.title) limit 25;
\echo === samples: title of another knowledge
select c.name, a.title from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.disamb = 0 and c.other_title > 0 order by md5(c.norm || a.title) limit 30;
\echo === samples: redirect of another knowledge (alias | article with the alias | where the redirect leads)
select c.name, a.title, (select string_agg(distinct b.title, '; ') from draft.name n join draft.article b using (knowledge_id)
                         where n.norm = c.norm and n.knowledge_id <> c.knowledge_id and not n.is_main)
from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.disamb = 0 and c.other_title = 0 and c.other_redirect > 0 order by md5(c.norm || a.title) limit 40;
\echo === samples: shared with another new alias
select c.name, string_agg(a.title, '; ') from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.disamb = 0 and c.other_title = 0 and c.other_redirect = 0 and c.sharers between 2 and 4
group by c.norm, c.name order by md5(c.norm) limit 25;
\echo === samples: free
select c.name, a.title from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.disamb = 0 and c.other_title = 0 and c.other_redirect = 0 and c.sharers = 1 order by md5(c.norm || a.title) limit 40;
\echo === samples: no letters, one or two characters
select c.name, a.title from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and (c.norm !~ '[[:alpha:]]' or length(c.norm) <= 2) order by md5(c.norm || a.title) limit 40;
\echo === samples: no Cyrillic letters, three characters and more
select c.name, a.title from probe_alias.cand c join draft.article a using (knowledge_id)
where not c.own and c.record_kind <> 1 and c.norm ~ '[[:alpha:]]' and length(c.norm) > 2 and c.norm !~ '[а-я]' order by md5(c.norm || a.title) limit 40;
