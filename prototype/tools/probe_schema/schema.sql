-- Data model proposal 02: table schema. Probe 010 creates it in the atlas_probe database.
-- Two layers, two schemas: atlas (author's layer, only grows) and draft (reloaded as a whole).
-- This is a proposal, not the product schema: in the product the application code creates the tables
-- after the spec is approved.
--
-- WARNING: drops the atlas, draft and probe schemas in this database, the author's layer included.
-- The author's decision (discussion 2, section 35): the data must not be lost. So the script refuses
-- to run unless it is told explicitly, and that is done only after a verified backup
-- (prototype/tools/db_backup) and with the author's consent.
-- Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -v confirm_wipe=yes -f schema.sql

\encoding UTF8
\if :{?confirm_wipe}
\else
\echo 'Refused: schema.sql erases the author''s layer. Take a backup, get the author''s consent, then pass -v confirm_wipe=yes.'
\quit
\endif
drop schema if exists probe cascade;
drop schema if exists draft cascade;
drop schema if exists atlas cascade;
drop schema if exists stage cascade;
create schema atlas;
create schema draft;
comment on schema atlas is 'Author''s layer: knowledge, descriptions, links, questions, trail. Only grows; a draft reload never touches it';
comment on schema draft is 'Draft built from Wikipedia dumps. Reloaded as a whole; nothing here is worth keeping';

-- One name-comparison rule for both loading and reconciliation: lower case, "ё" as "е", single spaces.
create function atlas.norm(text) returns text language sql immutable parallel safe
return replace(lower(regexp_replace(btrim($1), '\s+', ' ', 'g')), 'ё', 'е');
comment on function atlas.norm(text) is 'Name in comparable form: lower case, "ё" folded to "е", single spaces';

-- ===================================================================== author's layer

create table atlas.knowledge (
    id             integer generated always as identity primary key,
    title          text not null,
    origin         text not null check (origin in ('wikipedia', 'ai', 'author')),
    kind           text check (kind in ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact', 'concept', 'overview')),
    kind_source    text check (kind_source in ('wikidata', 'rule', 'ai')),
    wiki_page_id   integer,
    wikidata_id    integer,
    merged_into_id integer references atlas.knowledge,
    gone_at        date,
    created_at     timestamptz not null default now(),
    check ((kind is null) = (kind_source is null))
);
create unique index knowledge_wiki_page on atlas.knowledge (wiki_page_id) where wiki_page_id is not null;
comment on table atlas.knowledge is 'Knowledge: one row per thing that can be named. The id is issued once and never changes on a draft reload';
comment on column atlas.knowledge.title is 'Main name. For Wikipedia knowledge it is refreshed on reload';
comment on column atlas.knowledge.origin is 'Where it came from: wikipedia - an article exists; ai - named by the AI, no article ("outside the registry"); author - created by the author';
comment on column atlas.knowledge.kind is 'Kind of knowledge. Null - not determined (needs Wikidata)';
comment on column atlas.knowledge.kind_source is 'How the kind was obtained: Wikidata class, rule, or AI';
comment on column atlas.knowledge.wiki_page_id is 'Russian Wikipedia page id. The reload matches knowledge by it; null for knowledge outside the registry';
comment on column atlas.knowledge.wikidata_id is 'Wikidata id without the Q prefix. Null until page_props is loaded';
comment on column atlas.knowledge.merged_into_id is 'This knowledge was found to be the same as another one: everything is redirected there';
comment on column atlas.knowledge.gone_at is 'The article disappeared from the dump on this date. The knowledge and everything created about it stay';

create table atlas.name (
    id           integer generated always as identity primary key,
    knowledge_id integer not null references atlas.knowledge,
    name         text not null,
    norm         text not null,
    source       text not null check (source in ('ai', 'author')),
    created_at   timestamptz not null default now(),
    unique (knowledge_id, norm)
);
create index name_norm on atlas.name (norm);
comment on table atlas.name is 'Names that Wikipedia does not have: names of knowledge outside the registry, variants from the AI and the author. Wikipedia names live in draft.name';
comment on column atlas.name.norm is 'atlas.norm(name)';

create table atlas.generation (
    id             integer generated always as identity primary key,
    purpose        text not null check (purpose in ('card', 'verify', 'route')),
    model          text not null,
    prompt_version text,
    knowledge_id   integer references atlas.knowledge,
    started_at     timestamptz not null default now(),
    duration_ms    integer,
    raw_output     jsonb
);
comment on table atlas.generation is 'One AI call. Everything produced by it points here: description, links, claims, reconciliation, answer to a question';
comment on column atlas.generation.purpose is 'card - description and links of a knowledge; verify - second verification pass; route - answer and route for a question';
comment on column atlas.generation.raw_output is 'The AI response as received, kept for debugging';

create table atlas.description (
    id            integer generated always as identity primary key,
    knowledge_id  integer not null references atlas.knowledge,
    generation_id integer not null references atlas.generation,
    body          text not null,
    verification  text not null default 'ai_created' check (verification in ('ai_created', 'ai_verified', 'has_source', 'human_verified')),
    is_current    boolean not null default true,
    created_at    timestamptz not null default now()
);
create unique index description_current on atlas.description (knowledge_id) where is_current;
comment on table atlas.description is 'Description of a knowledge written by the AI. Old versions are kept: one is current, the rest stay';
comment on column atlas.description.verification is 'Verification step: created by AI, re-checked by AI, has a source, verified by a human';

create table atlas.link_family (
    id       smallint primary key,
    code     text not null unique,
    label    text not null unique,
    position smallint not null
);
comment on table atlas.link_family is 'Link family - the first layer of a link. The rows are data, not structure: the list can change without touching the schema';
comment on column atlas.link_family.label is 'Label shown to the reader, in the language of the atlas content';
insert into atlas.link_family values
    (1, 'structure', 'устройство', 1), (2, 'cause', 'причина', 2), (3, 'explanation', 'объяснение', 3),
    (4, 'history', 'история', 4), (5, 'application', 'применение', 5), (6, 'kinship_dispute', 'родство и спор', 6);

create table atlas.link_kind (
    id            integer generated always as identity primary key,
    family_id     smallint not null references atlas.link_family,
    label         text not null,
    reverse_label text,
    same_as_id    integer references atlas.link_kind,
    created_at    timestamptz not null default now(),
    unique (family_id, label)
);
comment on table atlas.link_kind is 'Link kind - the second layer. A growing dictionary: every new wording from the AI is added here';
comment on column atlas.link_kind.reverse_label is 'Label when the link is seen from its other end';
comment on column atlas.link_kind.same_as_id is 'This wording was folded into another one: links are not rewritten, the other label is shown';

create table atlas.link (
    id            integer generated always as identity primary key,
    from_id       integer not null references atlas.knowledge,
    to_id         integer not null references atlas.knowledge,
    kind_id       integer not null references atlas.link_kind,
    origin        text not null check (origin in ('article', 'ai', 'both')),
    generation_id integer not null references atlas.generation,
    created_at    timestamptz not null default now(),
    retired_at    timestamptz,
    check (from_id <> to_id)
);
create unique index link_active on atlas.link (from_id, to_id, kind_id) where retired_at is null;
create index link_to on atlas.link (to_id);
comment on table atlas.link is 'Link between two knowledge rows that the AI chose or added. Article links nobody chose live in draft.candidate';
comment on column atlas.link.origin is 'article - the AI picked it from the article links; ai - the AI added it, the article has no such link; both - the AI named it on its own and the article has it too';
comment on column atlas.link.retired_at is 'The link was withdrawn by a later generation. Never deleted: the trail may point to it';

create table atlas.claim (
    id               integer generated always as identity primary key,
    link_id          integer references atlas.link,
    knowledge_id     integer references atlas.knowledge,
    body             text not null,
    epistemic_status text check (epistemic_status in ('established', 'theory', 'hypothesis', 'interpretation')),
    verification     text not null default 'ai_created' check (verification in ('ai_created', 'ai_verified', 'has_source', 'human_verified')),
    generation_id    integer not null references atlas.generation,
    created_at       timestamptz not null default now(),
    check (num_nonnulls(link_id, knowledge_id) = 1)
);
create index claim_link on atlas.claim (link_id) where link_id is not null;
create index claim_knowledge on atlas.claim (knowledge_id) where knowledge_id is not null;
comment on table atlas.claim is 'Claim - the third layer of a link: one sentence about a link or about a knowledge itself';
comment on column atlas.claim.epistemic_status is 'Established, theory, hypothesis, interpretation. Null - the AI did not say';

create table atlas.reconciliation (
    id            integer generated always as identity primary key,
    generation_id integer not null references atlas.generation,
    context       text not null check (context in ('description', 'link', 'route')),
    said          text not null,
    outcome       text not null check (outcome in ('found', 'synonym', 'ambiguous', 'created')),
    knowledge_id  integer references atlas.knowledge,
    resolved_by   text check (resolved_by in ('ai', 'author')),
    created_at    timestamptz not null default now()
);
create index reconciliation_generation on atlas.reconciliation (generation_id);
create index reconciliation_open on atlas.reconciliation (id) where knowledge_id is null;
comment on table atlas.reconciliation is 'Reconciliation: every knowledge the AI named in generated text - how it was named and what it resolved to';
comment on column atlas.reconciliation.said is 'The name exactly as the AI wrote it';
comment on column atlas.reconciliation.outcome is 'found - exists under this name; synonym - exists under another name; ambiguous - several match, waiting for a choice; created - not found, a new knowledge was created';
comment on column atlas.reconciliation.resolved_by is 'Who picked the knowledge for an ambiguous name';

create table atlas.question (
    id            integer generated always as identity primary key,
    body          text not null,
    answer        text,
    generation_id integer references atlas.generation,
    parent_id     integer references atlas.question,
    created_at    timestamptz not null default now(),
    asked_at      timestamptz
);
comment on table atlas.question is 'The author''s question and its short answer. Follow-up questions suggested after an answer live here too';
comment on column atlas.question.parent_id is 'The question whose answer suggested this one';
comment on column atlas.question.asked_at is 'When the author asked it. Null - suggested but not asked';

create table atlas.route_step (
    question_id       integer not null references atlas.question,
    position          smallint not null,
    knowledge_id      integer references atlas.knowledge,
    reconciliation_id integer not null references atlas.reconciliation,
    why               text,
    primary key (question_id, position)
);
create index route_step_knowledge on atlas.route_step (knowledge_id);
comment on table atlas.route_step is 'A step of the route that answers a question. No knowledge until an ambiguous name is resolved';
comment on column atlas.route_step.why is 'One sentence: why this step is in the route';

create table atlas.visit (
    id                bigint generated always as identity primary key,
    knowledge_id      integer not null references atlas.knowledge,
    visited_at        timestamptz not null default now(),
    from_knowledge_id integer references atlas.knowledge,
    via_link_id       integer references atlas.link,
    question_id       integer references atlas.question
);
create index visit_knowledge on atlas.visit (knowledge_id);
create index visit_time on atlas.visit (visited_at);
comment on table atlas.visit is 'The author''s trail: where they went, when and from where. The sky shows only this';

create table atlas.draft_load (
    id             integer generated always as identity primary key,
    dump_name      text not null,
    loaded_at      timestamptz not null default now(),
    articles       integer not null,
    names          integer not null,
    candidates     integer not null,
    knowledge_new  integer not null,
    knowledge_gone integer not null,
    knowledge_back integer not null,
    renamed        integer not null
);
comment on table atlas.draft_load is 'Log of draft reloads: what arrived and what changed in the knowledge registry';

-- ===================================================================== draft

create table draft.article (
    knowledge_id integer not null,
    wiki_page_id integer not null,
    title        text not null,
    record_kind  smallint not null,
    text_bytes   integer not null,
    lead         text
);
comment on table draft.article is 'Wikipedia article: what the dump says about a knowledge';
comment on column draft.article.record_kind is '0 knowledge, 1 disambiguation page, 2 list, 3 year or date, 4 short stub';
comment on column draft.article.lead is 'First paragraph of the article - a ready description marked "from Wikipedia"';

create table draft.name (
    knowledge_id integer not null,
    name         text not null,
    norm         text not null,
    is_main      boolean not null,
    source       smallint not null
);
comment on table draft.name is 'Names from Wikipedia: article titles and redirects';
comment on column draft.name.source is '1 article title, 2 redirect';

create table draft.candidate (
    from_id integer not null,
    to_id   integer not null,
    place   smallint not null,
    clicks  integer
);
comment on table draft.candidate is 'Link candidate: a link from the text of one article to another. Raw material for the AI; no kind, no claim';
comment on column draft.candidate.place is '1 lead section, 2 infobox or template, 3 body text';
comment on column draft.candidate.clicks is 'Reader transitions per month. Null - fewer than ten';

-- Name lookup across both layers.
create view atlas.name_lookup as
    select norm, knowledge_id, name, 'draft'::text as layer from draft.name
    union all
    select norm, knowledge_id, name, 'atlas'::text from atlas.name;
comment on view atlas.name_lookup is 'All names of both layers - reconciliation searches here';
