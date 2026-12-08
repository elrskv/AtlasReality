-- Probe 019, step 2: the Russian aliases of Wikidata go into the registry of names of the draft.
-- Reads draft.article, draft.name (sources 1 and 2), probe_wd.page_item, probe_wd.alias.
-- Writes: probe_alias.decided (every alias with its verdict, rebuilt on every run) and rows of draft.name with source = 3.
-- Safe to run again: the rows with source = 3 are removed first, so a second run adds nothing twice;
-- after a draft reload (reload.sql truncates draft.name) the same run puts the aliases back.
-- Schema atlas is only read (the function atlas.norm).
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f add_aliases.sql
--
-- The rule (the assistant's choice on the author's behalf, discussion 2, sections 41 and 49; the author can cancel any line):
--   an alias of an article is added as its name unless
--   1. the article is a disambiguation page;
--   2. the alias has no letters or is shorter than three characters;
--   3. the article already has this name;
--   4. the alias is a name of a disambiguation page - Wikipedia itself calls the name ambiguous;
--   5. the alias is the title of another article - the title wins anyway;
--   6. more than five articles carry the alias - it is a description, not a name.
--   An alias that is a redirect to another article, or an alias of another article too, IS added:
--   the name becomes ambiguous and the accepted reconciliation rule settles it by the context.

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';

create schema if not exists probe_alias;
drop table if exists probe_alias.decided;

-- every alias of every article, cleaned: stress marks removed, spaces collapsed
create unlogged table probe_alias.decided as
select distinct on (a.knowledge_id, atlas.norm(x.name))
       a.knowledge_id, a.record_kind, x.name, atlas.norm(x.name) as norm, null::text as verdict, false as rival_redirect, 1 as carriers
from draft.article a join probe_wd.page_item p using (wiki_page_id) join probe_wd.alias s on s.item = p.item
cross join lateral (select btrim(regexp_replace(replace(replace(s.alias, U&'\0301', ''), U&'\0300', ''), '\s+', ' ', 'g')) as name) x
where atlas.norm(x.name) <> ''
order by a.knowledge_id, atlas.norm(x.name), x.name;
create index on probe_alias.decided (norm);
analyze probe_alias.decided;

-- the registry as Wikipedia gives it: titles and redirects only, so that a second run sees the same picture
create temp table reg as
select n.norm, n.knowledge_id, n.is_main, a.record_kind from draft.name n join draft.article a using (knowledge_id) where n.source in (1, 2);
create index on reg (norm);
analyze reg;

update probe_alias.decided d set verdict = case
    when d.record_kind = 1 then '1 on a disambiguation page'
    when d.norm !~ '[[:alpha:]]' or length(d.norm) < 3 then '2 no letters or shorter than three characters'
    when exists (select 1 from reg r where r.norm = d.norm and r.knowledge_id = d.knowledge_id) then '3 already a name of the article'
    when exists (select 1 from reg r where r.norm = d.norm and r.record_kind = 1) then '4 a name of a disambiguation page'
    when exists (select 1 from reg r where r.norm = d.norm and r.knowledge_id <> d.knowledge_id and r.is_main) then '5 the title of another article'
    end,
  rival_redirect = exists (select 1 from reg r where r.norm = d.norm and r.knowledge_id <> d.knowledge_id and not r.is_main and r.record_kind <> 1);

update probe_alias.decided d set carriers = x.n
from (select norm, count(*) as n from probe_alias.decided where verdict is null group by 1) x where x.norm = d.norm and d.verdict is null;
update probe_alias.decided set verdict = case when carriers > 5 then '6 carried by more than five articles' else 'added' end where verdict is null;
analyze probe_alias.decided;

\echo === every alias and its verdict
select verdict, count(*) as aliases, count(distinct knowledge_id) as articles from probe_alias.decided group by rollup (1) order by 1;

\echo === the added names: how sure they are
select case when rival_redirect then 'ambiguous: also a redirect to another article'
            when carriers > 1 then 'ambiguous: an alias of several articles'
            else 'the only owner of the name' end as added, count(*) as names
from probe_alias.decided where verdict = 'added' group by 1 order by 2 desc;

\echo === the added names by shape and by the record kind of the article
select case when norm !~ '[а-я]' then 'no Cyrillic letters' when norm ~ '[a-z]' then 'Cyrillic and Latin' else 'Cyrillic' end as shape, count(*) as names
from probe_alias.decided where verdict = 'added' group by 1 order by 2 desc;
select record_kind, count(*) as names, count(distinct knowledge_id) as articles from probe_alias.decided where verdict = 'added' group by 1 order by 1;

-- the lookup of the service (Reconciler.cs): every knowledge that has the name, in both layers
prepare look(text) as
select k.id, coalesce(a.record_kind, 0)::smallint, atlas.norm(k.title) = atlas.norm($1)
from (select distinct knowledge_id from atlas.name_lookup where norm = atlas.norm($1)) n
join atlas.knowledge k0 on k0.id = n.knowledge_id
join atlas.knowledge k on k.id = coalesce(k0.merged_into_id, k0.id)
left join draft.article a on a.knowledge_id = k.id;

begin;
delete from draft.name where source = 3;

\echo === BEFORE: the registry and the lookup of the service
select source, count(*) from draft.name group by 1 order by 1;
select pg_size_pretty(pg_total_relation_size('draft.name')) as size_of_draft_name;
explain (analyze, costs off, buffers off, summary on) execute look('Энтропия');
explain (analyze, costs off, buffers off, summary on) execute look('Борис Бугаев');
explain (analyze, costs off, buffers off, summary on) execute look('метод Герона');
explain (analyze, costs off, buffers off, summary on) execute look('Сёмга');

insert into draft.name (knowledge_id, name, norm, is_main, source)
select knowledge_id, name, norm, false, 3 from probe_alias.decided where verdict = 'added';
comment on column draft.name.source is '1 article title, 2 redirect, 3 Wikidata alias';
commit;
analyze draft.name;

\echo === AFTER: the registry and the lookup of the service
select source, count(*) from draft.name group by 1 order by 1;
select pg_size_pretty(pg_total_relation_size('draft.name')) as size_of_draft_name;
explain (analyze, costs off, buffers off, summary on) execute look('Энтропия');
explain (analyze, costs off, buffers off, summary on) execute look('Борис Бугаев');
explain (analyze, costs off, buffers off, summary on) execute look('метод Герона');
explain (analyze, costs off, buffers off, summary on) execute look('Сёмга');

\echo === what the lookup answers now (name | knowledge | source of the name)
select q.said, a.title, n.source
from (values ('Энтропия'), ('Борис Бугаев'), ('метод Герона'), ('Сёмга'), ('Штаты'), ('Пьер Кроза'), ('Юрий Гриценко'), ('Англия')) q(said)
left join draft.name n on n.norm = atlas.norm(q.said) left join draft.article a using (knowledge_id) order by 1, 3, 2;

\echo === no alias repeats a name the article already has
select count(*) as duplicates from (select knowledge_id, norm from draft.name group by 1, 2 having count(*) > 1 and bool_or(source = 3)) x;
