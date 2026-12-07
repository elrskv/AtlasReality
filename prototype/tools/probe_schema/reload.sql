-- Проба 010: перезаливка черновика. Слой автора при этом не трогается.
-- Читает три файла от prototype/tools/probe_pg/prepare.py.
--
-- Запуск: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -v dir=/load -v dump=ruwiki-20261201 -v simulate=0 -f reload.sql
-- simulate=1 изображает другую выгрузку: часть статей исчезает, часть переименована.

\encoding UTF8
\timing on
\set f_article :dir '/knowledge.tsv'
\set f_name :dir '/names.tsv'
\set f_candidate :dir '/candidates.tsv'

\echo === 1. файлы во временные таблицы
drop schema if exists stage cascade;
create schema stage;
-- k — номер записи внутри файла; между выгрузками он меняется, знание узнаётся по wiki_id
create unlogged table stage.article (k integer, wiki_id integer, title text, record_kind smallint, text_bytes integer, lead text);
create unlogged table stage.name (k integer, name text, norm text, is_main boolean, source smallint);
create unlogged table stage.candidate (from_k integer, to_k integer, place smallint, clicks integer);
copy stage.article   from :'f_article'   (format text, encoding 'UTF8');
copy stage.name      from :'f_name'      (format text, encoding 'UTF8');
copy stage.candidate from :'f_candidate' (format text, encoding 'UTF8');

\if :simulate
\echo === имитация другой выгрузки
delete from stage.article where k % 2000 = 7;
update stage.article set title = title || ' (переименовано)' where k % 2000 = 11;
-- и две статьи, на которые уже ссылается слой автора: одна исчезает, другая переименована
delete from stage.article where title = 'Второе начало термодинамики';
update stage.article set title = 'Энтропия (переименовано)' where title = 'Энтропия';
\endif
create unique index on stage.article (wiki_id);
analyze stage.article;

begin;

\echo === 2. реестр знаний: новые, переименованные, исчезнувшие, вернувшиеся
with ins as (
    insert into atlas.knowledge (title, origin, wiki_page_id)
    select s.title, 'wikipedia', s.wiki_id from stage.article s
    where not exists (select 1 from atlas.knowledge k where k.wiki_page_id = s.wiki_id)
    order by s.k
    returning 1)
select count(*) as n_new from ins \gset
with upd as (
    update atlas.knowledge k set title = s.title from stage.article s
    where k.wiki_page_id = s.wiki_id and k.title <> s.title
    returning 1)
select count(*) as n_renamed from upd \gset
with upd as (
    update atlas.knowledge k set gone_at = current_date
    where k.origin = 'wikipedia' and k.gone_at is null
      and not exists (select 1 from stage.article s where s.wiki_id = k.wiki_page_id)
    returning 1)
select count(*) as n_gone from upd \gset
with upd as (
    update atlas.knowledge k set gone_at = null
    where k.gone_at is not null and exists (select 1 from stage.article s where s.wiki_id = k.wiki_page_id)
    returning 1)
select count(*) as n_back from upd \gset

\echo === 3. соответствие «номер в файле — номер знания»
create unlogged table stage.map as
    select s.k, k.id from stage.article s join atlas.knowledge k on k.wiki_page_id = s.wiki_id;
alter table stage.map add primary key (k);
analyze stage.map;

\echo === 4. черновик заново
alter table draft.article drop constraint if exists article_pkey;
alter table draft.candidate drop constraint if exists candidate_pkey;
drop index if exists draft.name_norm, draft.name_knowledge, draft.candidate_to;
truncate draft.article, draft.name, draft.candidate;
insert into draft.article
    select m.id, s.wiki_id, s.title, s.record_kind, s.text_bytes, s.lead from stage.article s join stage.map m using (k);
insert into draft.name
    select m.id, n.name, atlas.norm(n.name), n.is_main, n.source from stage.name n join stage.map m using (k);
insert into draft.candidate
    select a.id, b.id, c.place, c.clicks
    from stage.candidate c join stage.map a on a.k = c.from_k join stage.map b on b.k = c.to_k;

\echo === 5. индексы
alter table draft.article add primary key (knowledge_id);
create index name_norm on draft.name (norm);
create index name_knowledge on draft.name (knowledge_id);
alter table draft.candidate add primary key (from_id, to_id);
create index candidate_to on draft.candidate (to_id, from_id);

insert into atlas.draft_load (dump_name, articles, names, candidates, knowledge_new, knowledge_gone, knowledge_back, renamed)
select :'dump', (select count(*) from draft.article), (select count(*) from draft.name), (select count(*) from draft.candidate),
       :n_new, :n_gone, :n_back, :n_renamed;

commit;

\echo === 6. уборка и статистика
drop schema stage cascade;
analyze atlas.knowledge;
analyze draft.article;
analyze draft.name;
analyze draft.candidate;
select * from atlas.draft_load order by id desc limit 1;
