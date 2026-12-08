-- Probe 020, step 7: what the system gives for well-known knowledge items.
-- Large areas: the sum of four votes (Wikidata, categories, links, vectors), each brought to a sum of one. The two strongest are shown.
-- Fine areas: area nodes the article is tied to - a Wikidata statement 4, a link in the first paragraph 3, another link 1,
--             a link back 1, plus six times the closeness of the vectors. The four strongest are shown.
-- Reads probe_areas, draft, probe_wd, probe_vec.d_e5s; writes nothing. One-off code.

\encoding UTF8
\pset footer off
set work_mem = '1GB';
set max_parallel_workers_per_gather = 0;
set hnsw.ef_search = 200;

create temp table d as
select t.knowledge_id, t.title from draft.article t
where t.record_kind = 0 and t.title in ('Энтропия', 'Чёрная дыра', 'Наполеон I', 'Фотосинтез', 'Возрождение', 'Римская империя', 'Эйнштейн, Альберт',
  'Квантовая механика', 'Бихевиоризм', 'Дезоксирибонуклеиновая кислота', 'Теорема Пифагора', 'Джаз', 'Борщ', 'Инфляция', 'Байкал', 'Война и мир',
  'Демократия', 'Буддизм', 'Искусственная нейронная сеть', 'Пушкин, Александр Сергеевич', 'Куликовская битва', 'Вирусы', 'Шахматы', 'Джомолунгма',
  'Интернет', 'Москва', 'Месси, Лионель', 'Матрица (фильм)', 'Toyota', 'Грипп', 'Кошка', 'Вода', 'Тетрис', 'Гравитация', 'Сознание', 'Алфавит');

create temp table v as
with f as (select d.knowledge_id, 'F' as way, x.area, x.w from d join probe_areas.f_vote x using (knowledge_id)),
c as (select d.knowledge_id, 'C' as way, s.area, sum(s.n::float8 / t.total) as w
      from d join probe_areas.cat c using (knowledge_id) join (select category, sum(n) as total from probe_areas.cat_stat group by 1) t on t.category = c.category
      join probe_areas.cat_stat s on s.category = c.category where t.total >= 3 group by 1, 3),
l as (select d.knowledge_id, 'L' as way, g.a1 as area, sum(case c.place when 1 then 3.0 else 1.0 end) as w
      from d join draft.candidate c on c.from_id = d.knowledge_id join probe_areas.g g on g.knowledge_id = c.to_id group by 1, 3),
vv as (select d.knowledge_id, 'V' as way, g.a1 as area, sum(n.sim) as w
       from d join probe_vec.d_e5s q on q.id = d.knowledge_id
       cross join lateral (select e.id, 1 - (e.v <=> q.v) as sim from probe_vec.d_e5s e order by e.v <=> q.v limit 31) n
       join probe_areas.g g on g.knowledge_id = n.id where n.id <> d.knowledge_id group by 1, 3),
u as (select * from f union all select * from c union all select * from l union all select * from vv)
select knowledge_id, area, sum(w / tot) as w from (select *, sum(w) over (partition by knowledge_id, way) as tot from u) x group by 1, 2;

create temp table fine as
with tie as (
  select d.knowledge_id, n.knowledge_id as node, 4.0 as w from d join probe_wd.c_art a using (knowledge_id)
    join probe_wd.claim c on c.item = a.item and c.prop in (101, 2579, 425, 641, 136, 1269, 921, 361)
    join probe_wd.c_art t on t.item = c.value join probe_areas.node n on n.knowledge_id = t.knowledge_id
  union all select d.knowledge_id, c.to_id, case c.place when 1 then 3.0 else 1.0 end from d join draft.candidate c on c.from_id = d.knowledge_id
    join probe_areas.node n on n.knowledge_id = c.to_id
  union all select d.knowledge_id, c.from_id, 1.0 from d join draft.candidate c on c.to_id = d.knowledge_id join probe_areas.node n on n.knowledge_id = c.from_id),
s as (select knowledge_id, node, sum(w) as w from tie where node <> knowledge_id group by 1, 2)
select s.knowledge_id, s.node, s.w + 6 * (1 - (q.v <=> e.v)) as score
from s join probe_vec.d_e5s q on q.id = s.knowledge_id join probe_vec.d_e5s e on e.id = s.node;

select d.title, coalesce(k.kind, '-') as kind,
       (select string_agg(area || ' ' || round((w / 4)::numeric, 2), ', ' order by w desc) from (select * from v where v.knowledge_id = d.knowledge_id order by w desc limit 2) x) as large_areas,
       (select string_agg(n.title, '; ' order by f.score desc) from (select * from fine f where f.knowledge_id = d.knowledge_id order by score desc limit 4) f
        join probe_areas.node n on n.knowledge_id = f.node) as fine_areas
from d left join draft.kind k using (knowledge_id) order by 2, 1;
