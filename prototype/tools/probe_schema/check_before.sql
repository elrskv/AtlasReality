-- Проба 010: что лежит в слое автора после загрузки проб 007 и 009, и как читается знание.
-- Заодно делает снимок реестра знаний, чтобы сравнить после перезаливки.

\encoding UTF8
\timing on
\echo === слой автора: сколько чего
select * from (values
    ('знаний всего', (select count(*) from atlas.knowledge)),
    ('из них заведено ИИ', (select count(*) from atlas.knowledge where origin = 'ai')),
    ('обращений к ИИ', (select count(*) from atlas.generation)),
    ('описаний', (select count(*) from atlas.description)),
    ('видов связи', (select count(*) from atlas.link_kind)),
    ('связей', (select count(*) from atlas.link)),
    ('утверждений', (select count(*) from atlas.claim)),
    ('записей сверки', (select count(*) from atlas.reconciliation)),
    ('вопросов', (select count(*) from atlas.question)),
    ('шагов маршрута', (select count(*) from atlas.route_step)),
    ('записей следа', (select count(*) from atlas.visit))) t(what, n);

\echo === сверка: исходы
select context, outcome, count(*) from atlas.reconciliation group by 1, 2 order by 1, 2;
\echo === знания, заведённые ИИ
select id, title from atlas.knowledge where origin = 'ai' order by id;
\echo === неоднозначные названия, ждут выбора
select context, said from atlas.reconciliation where outcome = 'ambiguous' order by id;
\echo === связи по происхождению
select origin, count(*) from atlas.link group by 1 order by 1;

\echo === поиск знания по названию через оба слоя
select distinct knowledge_id as k_entropy from atlas.name_lookup where norm = atlas.norm('Энтропия') limit 1 \gset
explain (analyze, costs off) select * from atlas.name_lookup where norm = atlas.norm('Приливное замедление');
select * from atlas.name_lookup where norm = atlas.norm('Приливное замедление');
select * from atlas.name_lookup where norm = atlas.norm('цикл кальвина');

\echo === вход в знание: описание
select d.body, d.verification, g.model from atlas.description d join atlas.generation g on g.id = d.generation_id
where d.knowledge_id = :k_entropy and d.is_current;
\echo === вход в знание: связи с видом и утверждением
select f.label as family, lk.label as kind, t.title as "to", l.origin, c.body as claim
from atlas.link l
join atlas.knowledge t on t.id = l.to_id
join atlas.link_kind lk on lk.id = l.kind_id
join atlas.link_family f on f.id = lk.family_id
left join atlas.claim c on c.link_id = l.id
where l.from_id = :k_entropy and l.retired_at is null
order by f.position, l.id;
\echo === вход в знание: кандидаты, которые ИИ не выбрал
select count(*) from draft.candidate c
where c.from_id = :k_entropy and not exists (select 1 from atlas.link l where l.from_id = c.from_id and l.to_id = c.to_id and l.retired_at is null);
\echo === маршрут первого вопроса и след по нему
select q.body, s.position, coalesce(k.title, '— ' || r.said) as step, r.outcome
from atlas.question q join atlas.route_step s on s.question_id = q.id
join atlas.reconciliation r on r.id = s.reconciliation_id
left join atlas.knowledge k on k.id = s.knowledge_id
where q.id = (select min(id) from atlas.question) order by s.position;
select v.id, k.title, p.title as came_from from atlas.visit v join atlas.knowledge k on k.id = v.knowledge_id
left join atlas.knowledge p on p.id = v.from_knowledge_id order by v.id;

\echo === снимок реестра для сравнения после перезаливки
drop table if exists probe.snapshot;
create table probe.snapshot as select id, wiki_page_id, title, origin from atlas.knowledge;
alter table probe.snapshot add primary key (id);
