-- Проба 010: что изменилось в реестре знаний и в слое автора после перезаливки черновика.
-- Сравнивает со снимком из check_before.sql.

\encoding UTF8
\timing on
\echo === реестр знаний против снимка
select * from (values
    ('знаний в снимке', (select count(*) from probe.snapshot)),
    ('знаний сейчас', (select count(*) from atlas.knowledge)),
    ('знание пропало из реестра', (select count(*) from probe.snapshot s where not exists (select 1 from atlas.knowledge k where k.id = s.id))),
    ('номер достался другой статье', (select count(*) from probe.snapshot s join atlas.knowledge k using (id) where s.wiki_page_id is distinct from k.wiki_page_id)),
    ('название изменилось', (select count(*) from probe.snapshot s join atlas.knowledge k using (id) where s.title <> k.title)),
    ('помечено исчезнувшим', (select count(*) from atlas.knowledge where gone_at is not null)),
    ('знаний, заведённых ИИ', (select count(*) from atlas.knowledge where origin = 'ai')),
    ('статей в черновике', (select count(*) from draft.article))) t(what, n);

\echo === слой автора: сколько чего
select * from (values
    ('обращений к ИИ', (select count(*) from atlas.generation)),
    ('описаний', (select count(*) from atlas.description)),
    ('видов связи', (select count(*) from atlas.link_kind)),
    ('связей', (select count(*) from atlas.link)),
    ('утверждений', (select count(*) from atlas.claim)),
    ('записей сверки', (select count(*) from atlas.reconciliation)),
    ('вопросов', (select count(*) from atlas.question)),
    ('шагов маршрута', (select count(*) from atlas.route_step)),
    ('записей следа', (select count(*) from atlas.visit))) t(what, n);

\echo === связи слоя автора, у которых знание исчезло из выгрузки
select f.title as "from", t.title as "to", t.gone_at, (select count(*) from draft.article a where a.knowledge_id = t.id) as in_draft
from atlas.link l join atlas.knowledge f on f.id = l.from_id join atlas.knowledge t on t.id = l.to_id
where f.gone_at is not null or t.gone_at is not null;

\echo === переименованное знание: описание и связи на месте
select k.id, k.title, s.title as was,
       (select count(*) from atlas.description d where d.knowledge_id = k.id) as descriptions,
       (select count(*) from atlas.link l where l.from_id = k.id) as links,
       (select count(*) from draft.candidate c where c.from_id = k.id) as candidates
from atlas.knowledge k join probe.snapshot s using (id)
where s.title = 'Энтропия';

\echo === знание, заведённое ИИ, по-прежнему находится по названию
select * from atlas.name_lookup where norm = atlas.norm('Приливное замедление');

\echo === журнал перезаливок
select * from atlas.draft_load order by id;
