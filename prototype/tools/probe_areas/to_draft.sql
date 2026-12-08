-- Probe 020, step 10: the areas go into the draft, where the service can read them (the author approved the system, discussion 2, §57).
--   draft.large_area        the list of large areas (18 now; the list is a hypothesis of the assistant)
--   draft.area              the large areas of a knowledge: the main one and, where it is strong enough, the second
--   draft.area_node         areas that are knowledge items themselves, with their large area
--   draft.area_node_parent  nesting of the area nodes as Wikidata tells it (subclass of, part of)
--   draft.area_tie          a knowledge and the area nodes it is tied to, with a weight and a rank; a lone link in the body is not a tie
-- Reads probe_areas.area (whole.sql), probe_areas.node (nodes.sql), probe_wd, draft.candidate. Schema atlas is not touched.
-- The tables are rebuilt from scratch on every run: they hold only what the dumps say, nothing of the author.
-- After a reload of the draft: apply.sql, nodes.sql, votes.sql, whole.sql, then this file.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f to_draft.sql

\encoding UTF8
\pset footer off
\timing on
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;

begin;
drop table if exists draft.area_tie, draft.area_node_parent, draft.area_node, draft.area, draft.large_area;

create table draft.large_area (
    code     text primary key,
    position smallint not null unique,
    name     text not null,
    name_en  text not null
);
comment on table draft.large_area is 'Large areas of knowledge, the upper level of the theme (probe 020). The list is a hypothesis of the assistant';
comment on column draft.large_area.name is 'Name as the atlas shows it to the author: in Russian';
insert into draft.large_area values
    ('math', 1, 'Математика и логика', 'Mathematics and logic'), ('physics', 2, 'Физика', 'Physics'),
    ('chemistry', 3, 'Химия и вещества', 'Chemistry and matter'), ('space', 4, 'Космос', 'Space'),
    ('earth', 5, 'Земля', 'Earth'), ('life', 6, 'Живая природа', 'Living nature'),
    ('medicine', 7, 'Медицина и здоровье', 'Medicine and health'), ('mind', 8, 'Психика и поведение', 'Mind and behaviour'),
    ('language', 9, 'Язык и письменность', 'Language and writing'), ('tech', 10, 'Техника', 'Technology'),
    ('society', 11, 'Общество', 'Society'), ('history', 12, 'История', 'History'),
    ('military', 13, 'Военное дело', 'Military'), ('religion', 14, 'Религия и мифология', 'Religion and mythology'),
    ('philosophy', 15, 'Философия', 'Philosophy'), ('art', 16, 'Искусство и развлечения', 'Art and entertainment'),
    ('sport', 17, 'Спорт', 'Sport'), ('everyday', 18, 'Культура и быт', 'Culture and daily life');

create table draft.area (
    knowledge_id integer primary key,
    area         text not null references draft.large_area,
    share        real not null,
    second_area  text references draft.large_area,
    second_share real,
    basis        text not null check (basis in ('votes', 'node_users')),
    check (second_area <> area),
    check ((second_area is null) = (second_share is null))
);
comment on table draft.area is 'Large areas of a knowledge (probe 020): the sum of the votes of Wikidata, the categories and the links';
comment on column draft.area.share is 'How sure the main area is, 0..1: its share among all votes for the knowledge; for basis node_users - its share among the users of the node';
comment on column draft.area.second_area is 'Given when its votes are at least half of the votes of the main area';
comment on column draft.area.basis is 'votes - the sum of votes; node_users - the knowledge is an area node, and the articles that name it as their area agree on another area more firmly than the votes do: theirs is taken';

-- An area node may take the area of its users ("Astronomy" is the field of astronomers, so it is space): the votes for the
-- article of a discipline itself are noisy (many go to philosophy). But users by genre pull to art ("Buddhism" is a genre
-- of paintings). So the surer of the two wins: the share of the main area among the users against its share among the votes.
create temp table node_users as
with u as (
  select n.knowledge_id, w.a1, count(*) as n
  from probe_areas.node n join probe_wd.c_art t using (knowledge_id)
  join probe_wd.claim c on c.value = t.item and c.prop in (101, 2579, 425, 641, 136)
  join probe_wd.c_art a on a.item = c.item join probe_areas.w w on w.knowledge_id = a.knowledge_id group by 1, 2)
select knowledge_id, (array_agg(a1 order by n desc, a1))[1] as top, (max(n)::float8 / sum(n))::real as top_share, sum(n) as users from u group by 1;
insert into draft.area
select a.knowledge_id,
       case when o.knowledge_id is not null then o.top else a.a1 end,
       case when o.knowledge_id is not null then o.top_share else a.w1 end,
       case when o.knowledge_id is not null then null else a.a2 end,
       case when o.knowledge_id is not null then null else a.w2 end,
       case when o.knowledge_id is not null then 'node_users' else 'votes' end
from probe_areas.area a left join node_users o on o.knowledge_id = a.knowledge_id and o.users >= 3 and o.top <> a.a1 and o.top_share > a.w1;
create index area_area on draft.area (area);

create table draft.area_node (
    knowledge_id integer primary key,
    area         text references draft.large_area,
    uses         integer not null,
    discipline   boolean not null,
    inbound      integer not null
);
comment on table draft.area_node is 'Areas that are knowledge items themselves, the lower level of the theme (probe 020): a concept that Wikidata names as a field, a sport or a genre 3+ times, or an instance of a discipline-like class';
comment on column draft.area_node.area is 'Large area of the node, the same as in draft.area';
comment on column draft.area_node.uses is 'How many times Wikidata names the article as a field of work, a field of study, a sport or a genre';
comment on column draft.area_node.discipline is 'Wikidata marks it as an academic discipline, a branch of science, a genre, a sport and the like';
comment on column draft.area_node.inbound is 'How many articles of the draft link to it';
insert into draft.area_node
select n.knowledge_id, a.area, n.uses, n.discipline, (select count(*) from draft.candidate c where c.to_id = n.knowledge_id)
from probe_areas.node n left join draft.area a using (knowledge_id);

create table draft.area_node_parent (
    node_id   integer not null references draft.area_node,
    parent_id integer not null references draft.area_node,
    primary key (node_id, parent_id),
    check (node_id <> parent_id)
);
comment on table draft.area_node_parent is 'Nesting of the area nodes as Wikidata tells it: subclass of, part of. Pairs that point at each other are left out; longer cycles are not checked';
create temp table par as
select distinct n.knowledge_id as node, p.knowledge_id as parent
from probe_areas.node n join probe_wd.c_art a using (knowledge_id) join probe_wd.claim c on c.item = a.item and c.prop in (279, 361)
join probe_wd.c_art pa on pa.item = c.value join probe_areas.node p on p.knowledge_id = pa.knowledge_id and p.knowledge_id <> n.knowledge_id;
insert into draft.area_node_parent
select node, parent from par x where not exists (select 1 from par y where y.node = x.parent and y.parent = x.node);
create index area_node_parent_parent on draft.area_node_parent (parent_id);

create table draft.area_tie (
    knowledge_id integer not null,
    node_id      integer not null references draft.area_node,
    weight       real not null,
    stated       boolean not null,
    rank         smallint not null,
    primary key (knowledge_id, node_id),
    check (knowledge_id <> node_id)
);
comment on table draft.area_tie is 'A knowledge and the area nodes it is tied to (probe 020). The first three or four by rank are the areas of the knowledge. A lone link in the body (weight 1) is not a tie and is not kept';
comment on column draft.area_tie.weight is 'Sum: a Wikidata statement 4 (field of work, studied by, field of occupation, sport, genre, facet of, main subject, part of), a link in the first paragraph 3, another link 1, a link back from the node 1';
comment on column draft.area_tie.stated is 'Wikidata itself names the node for the knowledge';
comment on column draft.area_tie.rank is 'Order within the knowledge: by weight, then by reader transitions from the knowledge to the node, then the node with fewer inbound links first';
insert into draft.area_tie
with t as (
  select a.knowledge_id, n.knowledge_id as node, 4.0 as w, 1 as src, 0 as clicks from probe_wd.c_art a
    join probe_wd.claim c on c.item = a.item and c.prop in (101, 2579, 425, 641, 136, 1269, 921, 361)
    join probe_wd.c_art t on t.item = c.value join draft.area_node n on n.knowledge_id = t.knowledge_id
  union all select c.from_id, c.to_id, case c.place when 1 then 3.0 else 1.0 end, 2, coalesce(c.clicks, 0) from draft.candidate c join draft.area_node n on n.knowledge_id = c.to_id
  union all select c.to_id, c.from_id, 1.0, 3, 0 from draft.candidate c join draft.area_node n on n.knowledge_id = c.from_id),
-- several statements about one node count once
s as (select knowledge_id, node, sum(w) as w, bool_or(src = 1) as stated, max(clicks) as clicks
      from (select knowledge_id, node, src, max(w) as w, max(clicks) as clicks from t where node <> knowledge_id group by 1, 2, 3) x
      group by 1, 2 having sum(w) >= 2)
select s.knowledge_id, s.node, s.w, s.stated, row_number() over (partition by s.knowledge_id order by s.w desc, s.clicks desc, n.inbound, s.node)
from s join draft.area_node n on n.knowledge_id = s.node join draft.article t on t.knowledge_id = s.knowledge_id and t.record_kind = 0;
create index area_tie_node on draft.area_tie (node_id, rank);
commit;
analyze draft.area;
analyze draft.area_node;
analyze draft.area_node_parent;
analyze draft.area_tie;

\echo === rows and size
select 'area' as t, count(*) as rows, pg_size_pretty(pg_total_relation_size('draft.area')) as size from draft.area
union all select 'area_node', count(*), pg_size_pretty(pg_total_relation_size('draft.area_node')) from draft.area_node
union all select 'area_node_parent', count(*), pg_size_pretty(pg_total_relation_size('draft.area_node_parent')) from draft.area_node_parent
union all select 'area_tie', count(*), pg_size_pretty(pg_total_relation_size('draft.area_tie')) from draft.area_tie;

\echo === articles of the draft: with a large area, with a second one, with a tie to an area node
select count(*) as articles, count(a.knowledge_id) as with_area, count(a.second_area) as with_second,
       (select count(distinct knowledge_id) from draft.area_tie) as with_a_tie, count(*) filter (where a.basis = 'node_users') as area_by_node_users
from draft.article t left join draft.area a using (knowledge_id) where t.record_kind = 0;

\echo === every row points to an article of the draft
select (select count(*) from draft.area x where not exists (select 1 from draft.article a where a.knowledge_id = x.knowledge_id and a.record_kind = 0)) as area_orphans,
       (select count(*) from draft.area_node x where not exists (select 1 from draft.article a where a.knowledge_id = x.knowledge_id and a.record_kind = 0)) as node_orphans,
       (select count(*) from draft.area_tie x where not exists (select 1 from draft.article a where a.knowledge_id = x.knowledge_id and a.record_kind = 0)) as tie_orphans;

\echo === area nodes by large area
select coalesce(l.name_en, 'no area') as large_area, count(*) as nodes from draft.area_node n left join draft.large_area l on l.code = n.area group by l.position, 1 order by l.position;

\echo === ties per knowledge
select count(*) as knowledge, round(avg(n), 1) as ties_avg, count(*) filter (where n > 4) as more_than_four, max(n) as most
from (select knowledge_id, count(*) as n from draft.area_tie group by 1) x;

\echo === what the service gets: well-known knowledge items
select t.title, coalesce(k.kind, '-') as kind, l1.name as area, round(a.share::numeric, 2) as share, l2.name as second_area,
       (select string_agg(nt.title, '; ' order by e.rank) from draft.area_tie e join draft.article nt on nt.knowledge_id = e.node_id
        where e.knowledge_id = t.knowledge_id and e.rank <= 4) as area_nodes
from draft.article t join draft.area a using (knowledge_id) left join draft.kind k using (knowledge_id)
join draft.large_area l1 on l1.code = a.area left join draft.large_area l2 on l2.code = a.second_area
where t.record_kind = 0 and t.title in ('Энтропия', 'Чёрная дыра', 'Наполеон I', 'Фотосинтез', 'Возрождение', 'Римская империя', 'Эйнштейн, Альберт',
  'Квантовая механика', 'Бихевиоризм', 'Дезоксирибонуклеиновая кислота', 'Теорема Пифагора', 'Джаз', 'Борщ', 'Инфляция', 'Байкал', 'Война и мир',
  'Демократия', 'Буддизм', 'Искусственная нейронная сеть', 'Пушкин, Александр Сергеевич', 'Куликовская битва', 'Вирусы', 'Шахматы', 'Джомолунгма',
  'Интернет', 'Москва', 'Месси, Лионель', 'Матрица (фильм)', 'Toyota', 'Грипп', 'Кошка', 'Вода', 'Тетрис', 'Гравитация', 'Сознание', 'Алфавит',
  'Астрономия', 'Психология', 'Термодинамика', 'Футбол', 'Механика', 'Образование', 'Экология', 'Филология')
order by 2, 1;

\echo === an area node from inside: parents, children, the knowledge tied to it most strongly
select t.title, (select string_agg(pt.title, '; ') from draft.area_node_parent p join draft.article pt on pt.knowledge_id = p.parent_id where p.node_id = t.knowledge_id) as parents,
       (select count(*) from draft.area_node_parent p where p.parent_id = t.knowledge_id) as children,
       (select count(*) from draft.area_tie e where e.node_id = t.knowledge_id) as tied,
       (select count(*) from draft.area_tie e where e.node_id = t.knowledge_id and e.rank <= 4) as tied_in_first_four
from draft.article t join draft.area_node n using (knowledge_id)
where t.title in ('Термодинамика', 'Физика', 'Астрономия', 'Психология', 'Футбол', 'Джаз', 'Генетика', 'Топология');

\echo === lookup time: the areas of one knowledge; the knowledge of one area node
select knowledge_id as id from draft.name where is_main and norm = 'энтропия' limit 1 \gset
select knowledge_id as node from draft.name where is_main and norm = 'термодинамика' limit 1 \gset
explain (analyze, costs off, buffers off, timing on, summary on)
select a.area, a.second_area, e.node_id from draft.area a left join draft.area_tie e on e.knowledge_id = a.knowledge_id and e.rank <= 4 where a.knowledge_id = :id;
explain (analyze, costs off, buffers off, timing on, summary on)
select knowledge_id from draft.area_tie where node_id = :node and rank <= 4;
