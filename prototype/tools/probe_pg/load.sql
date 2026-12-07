-- Проба 008, шаг 2: загрузка черновика в PostgreSQL и замеры.
-- Это не схема продукта, а одноразовый код пробы. Выполнен 7 декабря 2026 на PostgreSQL 18.7, вывод — в load_out.txt.
--
-- PostgreSQL работает в контейнере Docker; папка с файлами от prepare.py подключена как /load, эта папка — как /sql:
--   docker run -d --name atlas-pg-probe --shm-size=1g -e POSTGRES_PASSWORD=<случайный> -e POSTGRES_DB=atlas_probe
--     -v atlas_pg_probe:/var/lib/postgresql -v <data\probe_pg>:/load:ro -v <prototype\tools\probe_pg>:/sql:ro
--     postgres:18 -c shared_buffers=2GB -c maintenance_work_mem=1GB -c work_mem=64MB -c max_wal_size=8GB
--   docker exec atlas-pg-probe psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -v dir=/load -f /sql/load.sql
-- COPY читает файлы на стороне сервера.

\encoding UTF8
\timing on
\set f_knowledge :dir '/knowledge.tsv'
\set f_names :dir '/names.tsv'
\set f_candidates :dir '/candidates.tsv'

drop schema if exists draft cascade;
create schema draft;

-- Знание. sort: 0 знание, 1 страница значений, 2 список, 3 год или дата, 4 короткая заготовка.
-- Вида и идентификатора Wikidata пока нет: для них нужны page_props и Wikidata.
create table draft.knowledge (
    id         integer not null,
    wiki_id    integer,
    title      text    not null,
    sort       smallint not null,
    text_bytes integer,
    lead       text
);

-- Название. norm — строчными буквами, «ё» заменена на «е». source: 1 название статьи, 2 перенаправление.
create table draft.name (
    knowledge_id integer not null,
    name         text    not null,
    norm         text    not null,
    is_main      boolean not null,
    source       smallint not null
);

-- Кандидат в связи. place: 1 вводная часть, 2 карточка или шаблон, 3 основной текст.
create table draft.candidate (
    from_id integer not null,
    to_id   integer not null,
    place   smallint not null,
    clicks  integer
);

\echo === загрузка
copy draft.knowledge from :'f_knowledge' (format text, encoding 'UTF8');
copy draft.name      from :'f_names'     (format text, encoding 'UTF8');
copy draft.candidate from :'f_candidates' (format text, encoding 'UTF8');

\echo === индексы
alter table draft.knowledge add primary key (id);
create index name_norm on draft.name (norm);
create index name_knowledge on draft.name (knowledge_id);
alter table draft.candidate add primary key (from_id, to_id);
create index candidate_to on draft.candidate (to_id, from_id);

\echo === статистика для планировщика
analyze draft.knowledge;
analyze draft.name;
analyze draft.candidate;

\echo === размер
select c.relname as "таблица",
       c.reltuples::bigint as "строк",
       pg_size_pretty(pg_table_size(c.oid)) as "данные",
       pg_size_pretty(pg_indexes_size(c.oid)) as "индексы",
       pg_size_pretty(pg_total_relation_size(c.oid)) as "всего"
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'draft' and c.relkind = 'r'
order by pg_total_relation_size(c.oid) desc;
select pg_size_pretty(sum(pg_total_relation_size(c.oid))) as "черновик целиком"
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'draft' and c.relkind = 'r';

\echo === поиск по названию (сверка после генерации)
select k.id, k.title, k.sort from draft.name n join draft.knowledge k on k.id = n.knowledge_id
where n.norm = 'энтропия';
select k.id, k.title, k.sort from draft.name n join draft.knowledge k on k.id = n.knowledge_id
where n.norm = 'демон максвелла';
select k.id, k.title, k.sort from draft.name n join draft.knowledge k on k.id = n.knowledge_id
where n.norm = 'ссср';

\echo === соседи: обычное знание и узловая статья
select id as k_entropy from draft.knowledge where title = 'Энтропия' \gset
select id as k_russia  from draft.knowledge where title = 'Россия' \gset

-- исходящие кандидаты с названиями, как при входе в знание
select k.title, c.place, c.clicks from draft.candidate c join draft.knowledge k on k.id = c.to_id
where c.from_id = :k_entropy order by c.place, c.clicks desc nulls last limit 100;
-- входящие
select count(*) as "входящих у Энтропии" from draft.candidate where to_id = :k_entropy;
select count(*) as "входящих у России" from draft.candidate where to_id = :k_russia;
select k.title, c.clicks from draft.candidate c join draft.knowledge k on k.id = c.from_id
where c.to_id = :k_russia order by c.clicks desc nulls last limit 100;

\echo === два шага от знания (заготовка для маршрута)
select count(distinct c2.to_id) as "знаний в двух шагах от Энтропии"
from draft.candidate c1 join draft.candidate c2 on c2.from_id = c1.to_id
where c1.from_id = :k_entropy;
select count(distinct c2.to_id) as "знаний в двух шагах от России"
from draft.candidate c1 join draft.candidate c2 on c2.from_id = c1.to_id
where c1.from_id = :k_russia;

\echo === общие соседи двух знаний (связаны ли они через одно звено)
select id as k_bh from draft.knowledge where title = 'Чёрная дыра' \gset
select k.title from draft.candidate a join draft.candidate b on b.to_id = a.to_id
join draft.knowledge k on k.id = a.to_id
where a.from_id = :k_entropy and b.from_id = :k_bh limit 50;

\echo === 1000 случайных знаний: исходящие соседи одним запросом
explain (analyze, buffers, costs off)
select s.id, count(c.to_id)
from (select id from draft.knowledge where sort = 0 order by random() limit 1000) s
left join draft.candidate c on c.from_id = s.id
group by s.id;
