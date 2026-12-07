-- Probe 011: names the AI really gave in probes 007 and 009 that did not match an article title.
--   synonym   - found only through a redirect, so the right answer is known;
--   created / ambiguous - nothing matched, the right answer is unknown and is judged by eye.
-- ctx holds the knowledge the name appeared next to: the other steps of the route, or the knowledge
-- whose card named it. Also builds probe_vec.sub, the 100,000-row sample for comparing models.
-- One-off code. Run after real_007.sql: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f real_cases.sql

\encoding UTF8
\pset footer off
drop table if exists probe_vec.real;
create table probe_vec.real (id int generated always as identity primary key, said text, qnorm text,
    outcome text, target_id int, src text, ctx int[]);

-- probes 009 and 010: what lies in the author's layer
insert into probe_vec.real (said, qnorm, outcome, target_id, src, ctx)
select r.said, atlas.norm(r.said), min(r.outcome),
       case when min(r.outcome) = 'synonym' then min(r.knowledge_id) end,
       case when min(g.purpose) = 'route' then '009 route' else '007 card' end,
       array(select distinct x from unnest(
           array_agg(g.knowledge_id) ||
           array(select s.knowledge_id from atlas.question q join atlas.route_step s on s.question_id = q.id
                 where q.generation_id = any (array_agg(r.generation_id)))) x
           where x is not null and x is distinct from min(r.knowledge_id))
from atlas.reconciliation r join atlas.generation g on g.id = r.generation_id
where r.outcome in ('synonym', 'created', 'ambiguous')
group by r.said order by min(r.id);

-- probe 007, the "from memory" mode
insert into probe_vec.real (said, qnorm, outcome, target_id, src, ctx)
select m.said, atlas.norm(m.said), m.outcome,
       (select a.knowledge_id from draft.article a where a.title = m.target_title and a.record_kind = 0 limit 1),
       '007 memory',
       array(select a.knowledge_id from draft.article a where a.title = m.context_title and a.record_kind = 0)
from probe_vec.real_007 m
where not exists (select 1 from probe_vec.real x where x.qnorm = atlas.norm(m.said));

-- a name that matches a title after all is not a case
delete from probe_vec.real x where x.outcome = 'synonym'
    and (x.target_id is null or not exists (select 1 from probe_vec.doc d where d.knowledge_id = x.target_id));

select x.id, x.src, x.outcome, x.said, d.title as target, cardinality(x.ctx) as ctx
from probe_vec.real x left join probe_vec.doc d on d.knowledge_id = x.target_id order by x.id;

-- sample for comparing models: every right answer plus random knowledge up to 100,000
drop table if exists probe_vec.sub;
select setseed(0.11);
create table probe_vec.sub as
select target_id as id from probe_vec.test
union select target_id from probe_vec.real where target_id is not null
union select knowledge_id from (select knowledge_id from probe_vec.doc order by random() limit 97000) r;
alter table probe_vec.sub add primary key (id);
analyze probe_vec.sub;
select count(*) as sample_rows from probe_vec.sub;
