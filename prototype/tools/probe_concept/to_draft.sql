-- Probe 016, step 8: the kind of a knowledge goes into the draft, where the service can read it.
-- Reads probe_wd.c_kind (made by apply.sql); writes draft.kind. Schema atlas is not touched.
-- The table is rebuilt from scratch on every run: it holds only what Wikidata says, nothing of the author.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f to_draft.sql

\encoding UTF8
\pset footer off
\timing on

begin;
drop table if exists draft.kind;
create table draft.kind (
    knowledge_id integer primary key,
    kind         text not null check (kind in ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact',
                                               'concept', 'overview', 'fictional', 'service')),
    basis        text not null check (basis in ('instance', 'class_itself', 'subclass'))
);
comment on table draft.kind is 'Kind of a knowledge as Wikidata classes tell it (probe 016). No row - Wikidata is silent, the kind is set by the AI later';
comment on column draft.kind.kind is 'service - a Wikimedia page (disambiguation), not a knowledge';
comment on column draft.kind.basis is 'instance - the kind of the class the article is an instance of; class_itself - an instance of a single thing that is a class itself and is tied to nothing: a concept; subclass - the article is only a class: a sort of things';

insert into draft.kind
select knowledge_id, kind, case how when 'instance' then 'instance' when 'instance, but a class itself' then 'class_itself' else 'subclass' end
from probe_wd.c_kind where kind is not null;
create index kind_kind on draft.kind (kind);
commit;
analyze draft.kind;

\echo === rows by kind
select kind, count(*) from draft.kind group by 1 order by 2 desc;
select count(*) as rows, pg_size_pretty(pg_total_relation_size('draft.kind')) as size from draft.kind;

\echo === draft articles by record kind: how many have a kind
select a.record_kind, count(*) as articles, count(k.knowledge_id) as with_kind
from draft.article a left join draft.kind k using (knowledge_id) group by 1 order by 1;

\echo === every row points to an article of the draft
select count(*) as orphans from draft.kind k where not exists (select 1 from draft.article a where a.knowledge_id = k.knowledge_id);

\echo === what the service gets: neighbours of a knowledge by kind
select n.name, coalesce(k.kind, 'no kind') as kind, count(*) as candidates
from draft.name n join draft.candidate c on c.from_id = n.knowledge_id left join draft.kind k on k.knowledge_id = c.to_id
where n.is_main and n.norm in ('энтропия', 'черная дыра', 'возрождение') group by 1, 2 order by 1, 3 desc;

\echo === lookup time: the kind of one knowledge; the concepts among the neighbours of one knowledge
select knowledge_id as id from draft.name where is_main and norm = 'черная дыра' limit 1 \gset
explain (analyze, costs off, buffers off, timing on, summary on)
select kind from draft.kind where knowledge_id = :id;
explain (analyze, costs off, buffers off, timing on, summary on)
select c.to_id from draft.candidate c join draft.kind k on k.knowledge_id = c.to_id where c.from_id = :id and k.kind = 'concept';
