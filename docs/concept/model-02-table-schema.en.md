# Data model — proposal 02: table schema

- **Date:** 8 December 2026
- **Status:** the author settled two of the three questions on 8 December 2026 (discussion 2, §31); whether a question is a separate record is still open
- **Stage:** 3 — data model
- **Russian:** [`model-02-table-schema.ru.md`](model-02-table-schema.ru.md). The author reads and approves the Russian version; this one mirrors it.

A continuation of [`model-01-proposal.ru.md`](model-01-proposal.ru.md): the same parts, now as tables with fields. The schema has been created in the database and checked by probe 010 ([`../probes/010-schema-in-database.ru.md`](../probes/010-schema-in-database.ru.md)).

Where to look: pgAdmin at `http://127.0.0.1:5050`, server "Atlas", database `atlas_probe`. The schema text is [`schema.sql`](../../prototype/tools/probe_schema/schema.sql). Every table in the database carries a comment in English **[D]**.

**[D]** marks the author's decisions. Everything else is the assistant's hypothesis.

## Two layers — two schemas

| Schema | Layer | Rule |
|---|---|---|
| `atlas` | Author's layer **[D]** | Only grows. A reload never touches it |
| `draft` | Draft **[D]** | Wiped and loaded again. Nothing in it is worth keeping |

## The main rule: a knowledge id is issued once [D]

The author's layer points to knowledge. The draft gets reloaded. To keep the references intact:

- The knowledge registry `atlas.knowledge` lives **in the author's layer** and is never wiped.
- A reload recognises a knowledge by its Wikipedia page id. When an article is renamed, the knowledge id stays and the title is refreshed.
- A new article gets a new knowledge id.
- When an article disappears from the dump, the knowledge stays and gets a "gone" date. Its descriptions, links and trail stay with it.
- Knowledge "outside the registry" **[D]** is a row in the same registry with no page id. A reload neither sees nor touches it.

## Tables of the author's layer

| Table | What it is | Main fields |
|---|---|---|
| `knowledge` | Knowledge **[D]** | id; title; origin (Wikipedia, AI, author); kind and how it was obtained; page id; Wikidata id; "same as …"; gone date |
| `name` | Names Wikipedia does not have | knowledge; name; its comparable form; who gave it (AI, author) |
| `generation` | One AI call | purpose (card, verification, route); model; prompt version; time; raw response |
| `description` | Description of a knowledge | knowledge; AI call; text; verification step **[D]**; current or previous |
| `link_family` | Link family — first layer **[D]** | six rows; they are data, the list changes without touching the schema |
| `link_kind` | Link kind — second layer **[D]** | family; label; reverse label; "same as …" |
| `link` | Link **[D]** | from knowledge; to knowledge; kind; origin; AI call; when withdrawn |
| `claim` | Claim — third layer **[D]** | about a link or a knowledge; text; epistemic status **[D]**; verification step **[D]** |
| `reconciliation` | Reconciliation **[D]** | AI call; where it was named; how the AI named it; outcome; knowledge; who resolved the ambiguity |
| `question` | Question and answer **[D]** | text; answer; AI call; which question suggested it; when asked |
| `route_step` | Route step **[D]** | question; position; knowledge; reconciliation row; why this step |
| `visit` | Trail **[D]** | knowledge; when; where from; via which link; under which question |
| `draft_load` | Reload log | what arrived; how many knowledge rows were new, gone, back, renamed |

## Tables of the draft

| Table | What it is | Rows |
|---|---|---|
| `article` | Article: title, record kind, size, first paragraph | 2.13 M |
| `name` | Article titles and redirects | 5.02 M |
| `candidate` | Link candidate **[D]**: from knowledge, to knowledge, place, reader transitions | 45.4 M |

Reconciliation looks a name up in both layers at once, through the view `atlas.name_lookup`.

## Decisions built into the schema

All of them are the assistant's hypotheses.

- **An AI call is a record of its own.** Model, time and raw response are stored once; description, links, claims and reconciliation point to it. This shows what came from what.
- **Reconciliation is about the name, not about the link.** Outcomes: found, found by synonym, ambiguous, created. Whether the article had the link is a separate field on the link: from the article, from the AI, from both. Proposal 01 mixed the two into four outcomes.
- **A question is not a knowledge.** Concept 0.3 carried the hypothesis "a question is stored as a knowledge, a route as its links". Here questions and route steps have their own tables: a question has no title, synonyms or article, and a step has a position.
- **Follow-up questions sit next to asked ones.** A suggested question is a row with no "asked" date.
- **Nothing is deleted.** A previous description is marked not current, a withdrawn link gets a date. The trail may point to either.
- **Link kinds grow on their own.** Every new wording from the AI is a new row. Folding is done with a "same as …" mark, without rewriting links.
- **Record kind stays in the draft.** Knowledge, disambiguation page, list, date, stub — this is a selection rule and may change with every reload.
- **One name-comparison rule** — a function in the database. Both loading and reconciliation use it.
- **Table and column names, code values and database comments are in English [D].** The content of the atlas stays Russian: knowledge titles, descriptions, link labels — Russian only in the author's version **[D]** (discussion 2, §32).

## Glossary: word in the documents — table in the database

| In the Russian documents | In English | In the database |
|---|---|---|
| знание | knowledge | `atlas.knowledge` |
| название, синоним | name, synonym | `atlas.name`, `draft.name` |
| обращение к ИИ | AI call | `atlas.generation` |
| описание | description | `atlas.description` |
| семейство связи | link family | `atlas.link_family` |
| вид связи | link kind | `atlas.link_kind` |
| связь | link | `atlas.link` |
| утверждение | claim | `atlas.claim` |
| сверка | reconciliation | `atlas.reconciliation` |
| вопрос | question | `atlas.question` |
| шаг маршрута | route step | `atlas.route_step` |
| след | trail | `atlas.visit` |
| перезаливка | reload | `atlas.draft_load` |
| статья | article | `draft.article` |
| кандидат в связи | link candidate | `draft.candidate` |
| род записи | record kind | `draft.article.record_kind` |
| вид знания | kind of knowledge | `atlas.knowledge.kind` |
| ступень проверки | verification step | `verification` |
| эпистемический статус | epistemic status | `epistemic_status` |
| черновик | draft | schema `draft` |
| слой автора | author's layer | schema `atlas` |
| вне реестра | outside the registry | `origin = 'ai'` |

## What probe 010 checked

- **The schema can be created and filled.** A full draft load takes about two minutes; the database is 6.3 GB.
- **Entering a knowledge can be written and read.** Ten knowledge rows from probe 007: 10 descriptions, 76 links, 73 link kinds, 76 claims. The description and links of "Энтропия" (Entropy) read in fractions of a millisecond.
- **A question with its route can be written.** Six questions from probe 009: 36 steps, three of them knowledge outside the registry created on the fly, one step waiting for a choice ("Терция").
- **A reload does not break the author's layer.** A different dump was imitated: 1,068 articles gone, 1,068 renamed, including two that the author's layer points to. No knowledge id changed and no row of the author's layer was lost. The reverse reload put everything back.

What the probe did not check:

- **A real second dump.** The "different dump" was made by editing the same one. What a real one brings: an article deleted and created again under a new page id gives two knowledge rows with one title, the old one with descriptions and a new empty one. There is no rule for that case.
- **The application.** The data was written by one-off code inside the database. There is no .NET code.
- **Concurrency.** During a reload the draft is closed for reading for about a minute and a half.
- **A large author's layer.** It holds hundreds of rows; behaviour at tens of thousands was not measured.

## What the schema does not have

- **Areas.** How to define them is not decided.
- **Sources** for the "has a source" step. Two first steps are enough for version 1 — this is the assistant's reading, the author did not approve it.
- **A procedure for merging knowledge.** The "same as …" field exists; who finds duplicates and how is not described.
- **Choosing for an ambiguous name.** The row waits and the "resolved by" field exists; the method itself is untested.
- **Comparison by meaning** (vector search).
- **Other users, game mechanics, star placement.**

## Three questions to the author

The author's answers, 8 December 2026 (discussion 2, §31).

1. **A knowledge id is issued once, and a reload recognises a knowledge by its Wikipedia page id — agreed?** Everything else rests on this. **[D] Yes.**
2. **A question is a separate record, not a knowledge — agreed?** This changes a hypothesis of concept 0.3. **Not decided:** the author asked for the assistant's opinion.
3. **English table and column names, Russian comments in the database — agreed?** **[D] Everything in English, comments included.** More broadly: everything is in English except the conversation between the author and the assistant; documents have two versions, English and Russian.

## What comes next if the proposal is accepted

- Spec 001: the data model. Product code and the spec process start with it.
- Download `page_props` (59 MB, needs the author's permission) to fill in the Wikidata id.
