-- Data of the replay set for the proposed links (spec B004, plan "Recorded answers and data of the set"): the stars R-R5 and S,
-- the targets T2 and T3, and the visits that make the stars appear in the sky. Run by src\tools\Seed-Replay.ps1 on a copy only.
-- Every statement is guarded by "not exists": a second run changes nothing. The letters are the plan's marks, never a title.

create temporary table seed_knowledge (title text primary key, origin text not null, source text not null);
insert into seed_knowledge (title, origin, source) values
    ('Эффект стеклянного маятника', 'ai', 'ai'),
    ('Парадокс двух библиотекарей', 'ai', 'ai'),
    ('Закон убывающего эха', 'ai', 'ai'),
    ('Гипотеза соляного компаса', 'ai', 'ai'),
    ('Принцип седьмого моста', 'ai', 'ai'),
    ('Теорема о забытом зонтике', 'ai', 'ai'),
    ('Домашняя обсерватория автора', 'author', 'author'),
    ('Метод обратной карты Ларионова', 'ai', 'ai');

-- Knowledge: one row per title and origin.
insert into atlas.knowledge (title, origin)
select s.title, s.origin from seed_knowledge s
where not exists (select 1 from atlas.knowledge k where k.title = s.title and k.origin = s.origin);

-- The name the reconciler finds the knowledge by (it looks at draft.name and atlas.name by the normal form only).
insert into atlas.name (knowledge_id, name, norm, source)
select k.id, s.title, atlas.norm(s.title), s.source
from seed_knowledge s join atlas.knowledge k on k.title = s.title and k.origin = s.origin
where not exists (select 1 from atlas.name n where n.knowledge_id = k.id and n.norm = atlas.norm(s.title));

-- Visits of the six stars: without one they are not in the sky. A long past date; the other columns stay empty.
insert into atlas.visit (knowledge_id, visited_at)
select k.id, timestamptz '2026-01-01'
from seed_knowledge s join atlas.knowledge k on k.title = s.title and k.origin = s.origin
where s.title not in ('Домашняя обсерватория автора', 'Метод обратной карты Ларионова')
  and not exists (select 1 from atlas.visit v where v.knowledge_id = k.id);

-- J2: the knowledge "Ветер", found by the main title in the dumps (draft.name, normal form); it has an article and is not merged.
-- A knowledge that already has a visit is left as it is.
insert into atlas.visit (knowledge_id, visited_at)
select k.id, timestamptz '2026-01-01'
from atlas.knowledge k
where k.origin = 'wikipedia' and k.merged_into_id is null
  and exists (select 1 from draft.name d where d.knowledge_id = k.id and d.is_main and d.norm = atlas.norm('Ветер'))
  and not exists (select 1 from atlas.visit v where v.knowledge_id = k.id)
order by k.id
limit 1;

-- Self-check (a failure stops psql, and Seed-Replay.ps1 throws): each of the eight knowledges has a name row; the stars of the sky
-- (the condition of SkyReader.ReadStarsAsync: routes of asked questions and visits) hold the six stars and J2.
create temporary table seed_j2 as
select k.id from atlas.knowledge k
where k.origin = 'wikipedia' and k.merged_into_id is null
  and exists (select 1 from draft.name d where d.knowledge_id = k.id and d.is_main and d.norm = atlas.norm('Ветер'))
  and exists (select 1 from atlas.visit v where v.knowledge_id = k.id)
order by k.id
limit 1;

do $check$
declare missing text;
begin
    if not exists (select 1 from seed_j2) then
        raise exception 'J2 has no knowledge with an article and a visit';
    end if;
    select string_agg(s.title, ', ') into missing
    from seed_knowledge s join atlas.knowledge k on k.title = s.title and k.origin = s.origin
    where not exists (select 1 from atlas.name n where n.knowledge_id = k.id and n.norm = atlas.norm(s.title));
    if missing is not null then
        raise exception 'no row of atlas.name for: %', missing;
    end if;
    select string_agg(coalesce(k.title, s.title), ', ') into missing
    from seed_knowledge s join atlas.knowledge k on k.title = s.title and k.origin = s.origin
    where s.title not in ('Домашняя обсерватория автора', 'Метод обратной карты Ларионова')
      and k.id not in (select st.id from (select rs.knowledge_id as id from atlas.route_step rs
                                          join atlas.question q on q.id = rs.question_id
                                          where rs.knowledge_id is not null and q.asked_at is not null
                                          union select knowledge_id from atlas.visit) st);
    if missing is not null then
        raise exception 'not among the stars of the sky: %', missing;
    end if;
    if not exists (select 1 from seed_j2 j join atlas.visit v on v.knowledge_id = j.id) then
        raise exception 'J2 is not among the stars of the sky';
    end if;
end
$check$;

select 'J2 = ' || id from seed_j2
union all
select s.title || ' = ' || k.id from seed_knowledge s join atlas.knowledge k on k.title = s.title and k.origin = s.origin;
