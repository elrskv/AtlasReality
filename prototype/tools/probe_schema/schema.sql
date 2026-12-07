-- Предложение 02 по модели данных: схема таблиц. Проба 010 создаёт её в базе atlas_probe.
-- Два слоя — две схемы: atlas (слой автора, только растёт) и draft (черновик, перезаливается целиком).
-- Это предложение, а не схема продукта: в продукте таблицы создаст код приложения после утверждения спеки.
--
-- Запуск: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f schema.sql
-- ВНИМАНИЕ: стирает схемы atlas, draft и probe в этой базе.

\encoding UTF8
drop schema if exists probe cascade;
drop schema if exists draft cascade;
drop schema if exists atlas cascade;
drop schema if exists stage cascade;
create schema atlas;
create schema draft;
comment on schema atlas is 'Слой автора: знания, описания, связи, вопросы, след. Только растёт, перезаливка черновика его не трогает';
comment on schema draft is 'Черновик из выгрузок Википедии. Перезаливается целиком; здесь нет ничего, чего жалко';

-- Одно правило сравнения названий для загрузки и для сверки: строчные буквы, «ё» как «е», лишние пробелы убраны.
create function atlas.norm(text) returns text language sql immutable parallel safe
return replace(lower(regexp_replace(btrim($1), '\s+', ' ', 'g')), 'ё', 'е');
comment on function atlas.norm(text) is 'Название в виде для сравнения: строчные буквы, «ё» как «е», одиночные пробелы';

-- ===================================================================== слой автора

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
comment on table atlas.knowledge is 'Знание: одна запись на то, что можно назвать. Номер выдаётся один раз и не меняется при перезаливке черновика';
comment on column atlas.knowledge.title is 'Основное название. Для знаний из Википедии обновляется при перезаливке';
comment on column atlas.knowledge.origin is 'Откуда знание: wikipedia — статья есть; ai — назвал ИИ, статьи нет («вне реестра»); author — завёл автор';
comment on column atlas.knowledge.kind is 'Вид знания. Пусто — не определён (нужны данные Wikidata)';
comment on column atlas.knowledge.kind_source is 'Как получен вид: по классу Wikidata, по правилу, от ИИ';
comment on column atlas.knowledge.wiki_page_id is 'Номер статьи русской Википедии. По нему перезаливка узнаёт знание; у знаний «вне реестра» пусто';
comment on column atlas.knowledge.wikidata_id is 'Номер в Wikidata без буквы Q. Пусто, пока не загружена таблица page_props';
comment on column atlas.knowledge.merged_into_id is 'Знание признано тем же, что другое: все обращения идут туда';
comment on column atlas.knowledge.gone_at is 'Статья исчезла из выгрузки с этой даты. Знание и всё созданное о нём остаётся';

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
comment on table atlas.name is 'Названия, которых нет в Википедии: имена знаний «вне реестра», варианты от ИИ и автора. Названия из Википедии — в draft.name';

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
comment on table atlas.generation is 'Одно обращение к ИИ. На него ссылается всё, что из него получено: описание, связи, утверждения, сверка, ответ на вопрос';
comment on column atlas.generation.purpose is 'card — описание и связи знания; verify — второй проход проверки; route — ответ и маршрут по вопросу';
comment on column atlas.generation.raw_output is 'Ответ ИИ как пришёл — чтобы разбирать ошибки';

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
comment on table atlas.description is 'Описание знания, написанное ИИ. Старые версии не стираются: действующая одна, прежние остаются';
comment on column atlas.description.verification is 'Ступень проверки: создано ИИ, перепроверено ИИ, есть источник, проверено человеком';

create table atlas.link_family (
    id       smallint primary key,
    code     text not null unique,
    label    text not null unique,
    position smallint not null
);
comment on table atlas.link_family is 'Семейство связи — первый слой. Строки — данные, а не устройство: список можно менять без переделки схемы';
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
comment on table atlas.link_kind is 'Вид связи — второй слой. Справочник растёт: каждую новую формулировку ИИ добавляет сюда';
comment on column atlas.link_kind.reverse_label is 'Подпись при взгляде с другого конца связи';
comment on column atlas.link_kind.same_as_id is 'Формулировка сведена к другой: связи не переписываются, показывается подпись той';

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
comment on table atlas.link is 'Связь между знаниями, которую выбрал или добавил ИИ. Ссылки из статей, которые никто не выбирал, — в draft.candidate';
comment on column atlas.link.origin is 'article — ИИ выбрал из ссылок статьи; ai — добавил сам, в статье ссылки нет; both — назвал сам, и в статье она есть';
comment on column atlas.link.retired_at is 'Связь снята при новой генерации. Не стирается: на неё может ссылаться след';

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
comment on table atlas.claim is 'Утверждение — третий слой связи: одно предложение о связи или о самом знании';
comment on column atlas.claim.epistemic_status is 'Установлено, теория, гипотеза, интерпретация. Пусто — ИИ не указал';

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
comment on table atlas.reconciliation is 'Сверка: каждое знание, названное ИИ в тексте, — как он его назвал и во что это превратилось';
comment on column atlas.reconciliation.outcome is 'found — есть под этим названием; synonym — есть под другим; ambiguous — подходит несколько, ждёт выбора; created — нет, заведено новое';
comment on column atlas.reconciliation.resolved_by is 'Кто выбрал знание для неоднозначного названия';

create table atlas.question (
    id            integer generated always as identity primary key,
    body          text not null,
    answer        text,
    generation_id integer references atlas.generation,
    parent_id     integer references atlas.question,
    created_at    timestamptz not null default now(),
    asked_at      timestamptz
);
comment on table atlas.question is 'Вопрос автора и короткий ответ. Следующие вопросы, предложенные после ответа, лежат здесь же';
comment on column atlas.question.parent_id is 'Вопрос, после ответа на который этот был предложен';
comment on column atlas.question.asked_at is 'Когда автор задал вопрос. Пусто — вопрос предложен, но не задан';

create table atlas.route_step (
    question_id       integer not null references atlas.question,
    position          smallint not null,
    knowledge_id      integer references atlas.knowledge,
    reconciliation_id integer not null references atlas.reconciliation,
    why               text,
    primary key (question_id, position)
);
create index route_step_knowledge on atlas.route_step (knowledge_id);
comment on table atlas.route_step is 'Шаг маршрута по вопросу. Знания нет, пока неоднозначное название не разобрано';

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
comment on table atlas.visit is 'След автора: куда зашёл, когда и откуда. На небе — только это';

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
comment on table atlas.draft_load is 'Журнал перезаливок черновика: что пришло и что изменилось в реестре знаний';

-- ===================================================================== черновик

create table draft.article (
    knowledge_id integer not null,
    wiki_page_id integer not null,
    title        text not null,
    record_kind  smallint not null,
    text_bytes   integer not null,
    lead         text
);
comment on table draft.article is 'Статья Википедии: то, что о знании пришло из выгрузки';
comment on column draft.article.record_kind is '0 знание, 1 страница значений, 2 список, 3 год или дата, 4 короткая заготовка';
comment on column draft.article.lead is 'Первый абзац статьи — готовое описание с пометкой «из Википедии»';

create table draft.name (
    knowledge_id integer not null,
    name         text not null,
    norm         text not null,
    is_main      boolean not null,
    source       smallint not null
);
comment on table draft.name is 'Названия из Википедии: название статьи и перенаправления';
comment on column draft.name.source is '1 название статьи, 2 перенаправление';

create table draft.candidate (
    from_id integer not null,
    to_id   integer not null,
    place   smallint not null,
    clicks  integer
);
comment on table draft.candidate is 'Кандидат в связи: ссылка из текста одной статьи на другую. Сырьё для ИИ, без вида и утверждения';
comment on column draft.candidate.place is '1 вводная часть, 2 карточка или шаблон, 3 основной текст';
comment on column draft.candidate.clicks is 'Переходов читателей за месяц. Пусто — меньше десяти';

-- Поиск знания по названию сразу в обоих слоях.
create view atlas.name_lookup as
    select norm, knowledge_id, name, 'draft'::text as layer from draft.name
    union all
    select norm, knowledge_id, name, 'atlas'::text from atlas.name;
comment on view atlas.name_lookup is 'Все названия обоих слоёв — по нему идёт сверка';
