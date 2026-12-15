# Spec B001 — data model and service skeleton

- **Version:** 1.4 (draft; 1.3.3 is in force, accepted 11 December 2026)
- **Status:** draft of version 1.4
- **Date:** 15 December 2026
- **Russian version:** [`B001-data-model-and-service-skeleton.ru.md`](B001-data-model-and-service-skeleton.ru.md) — the author reads and approves the Russian one

Basis — the author's words: «PoC доказал себя кажется. мне нравится» (“the PoC seems to have proven itself, I like it”) (discussion 2, §62), «пора готовиться к первой спеке» (“it's time to get ready for the first spec”) (§63), «Пиши спеку» (“Write the spec”) (§71), «давай писать сервис с нуля. наш прототип не пригоден» (“let's write the service from scratch, our prototype is not fit”) (§74). The author set the boundaries of the spec in §74: API only, the probe moves to its own copy of the database, the «вопрос» scenario (“question”) is here.

## Related documents

The spec relies on them and does not retell them.

- Service structure: [ADR 0001](../../adr/0001-backend-application-shape.en.md), [0002](../../adr/0002-mediator-and-cqrs.en.md), [0003](../../adr/0003-data-access-ef-core.en.md), [0004](../../adr/0004-distributed-cache.en.md), [0005](../../adr/0005-mediator-library-license.en.md), [0007](../../adr/0007-database-outside-docker.en.md), [0008](../../adr/0008-backend-assemblies-and-style.en.md), [0009](../../adr/0009-service-message-localisation.ru.md); version 1.3 also [0010](../../adr/0010-idempotent-ai-commands.ru.md) (repeating a question submission).
- The changes from spec [B002](B002-sky-files-and-home-network.en.md) (section «Изменения в B001», “Changes to B001”) are in force; version 1.3 does not repeat them.
- Standards: [service code](../../code-design/backend.en.md), [database schema](../../db-design/standards.en.md). The author has not read them yet (§74); if he edits them on reading, the plan follows the edited versions.
- Model: [table schema, proposal 02](../../concept/model-02-table-schema.en.md); checked by probes [010](../../probes/010-schema-in-database.en.md) and [017](../../probes/017-service-skeleton.en.md).
- Words and scenarios: [glossary](../../analysis/glossary.ru.md) (Russian), [version 1 scenarios](../../analysis/use-cases.ru.md) (Russian) — scenarios 1–5 and 7–9 are covered here, without a screen: their steps are carried out by API requests.
- Prohibitions when working with the database: `CLAUDE.md`, section «Данные в базе терять нельзя» (“Data in the database must not be lost”).

## Constitution check

| Article | How the spec follows it |
|---|---|
| 1. Version 1 is for the author only | No users, no sign-in, no permissions |
| 3. The next interesting thing is ready in advance | Three next questions come with the answer |
| 6. The whole graph is not shown at once | The API returns the author's sky — their questions and visited stars — and the neighbours of one star, not the whole graph |
| 8. Local application, phone over the home network | In this spec the product listens only on this PC: the firewall is not changed. The probe on its own copy of the database is what opens from the phone (§74). The product goes onto the network together with the new sky |
| 10. Content is created by AI, and this is visible | Every AI answer is recorded in `atlas.generation`; its verification level is «создано ИИ» ("created by AI"), and the API returns this level with the answer |
| 11. Wikidata is the passport, the AI builds the graph | The AI writes the route itself, then the named knowledge items are reconciled with the database (§37). «После каждой генерации текст сверяется с базой» (“after each generation the text is checked against the database”) (§26–27) is said about generating a **description** (the card): B001 has no card, so reconciling a card's text belongs to the card's spec. The text of an answer to a question is not a description: the knowledge items that become stars are steps of the route, and they are reconciled; names that appear only in the answer text do not become stars and do not go into the database. Ways by the rule (`draft.first_ways`) — only for a star without a card; for a star with a card — only the card's links (version 1.3, §114) |
| 12. The author is not asked constantly | Reconciliation runs without the author; there are no «ждёт разбора» ("awaiting review") queues |
| 13. Data must not be lost | A copy of the author's layer before the probe moves and before every migration; a migration is first run on the restored copy; before and after, the contents of the tables are compared, not only the row counts (version 1.3) |
| 14. Two layers; a knowledge number is issued once | Migrations own only the `atlas` schema; the product only reads the draft; knowledge numbers do not change |
| 15. Language | Code, schema, comments and the API description are English, and so are the examples in the API description; the atlas content in the examples is Russian. Service messages (`title` and `detail` of errors) come from resources under ADR 0009, the first language is Russian; there are no message texts in the code (version 1.3, §114) |
| 16. Documents in two versions | The English version of the spec comes after approval |
| 20. Spec, plan, tasks | Code in `src/` starts after this spec is approved; the plan and tasks are accepted by the assistant after a blind check (§88; versions up to 1.3 said here «слово автора по плану» ("the author's word on the plan")) |
| 22. Service stack | The stack named by the author, per ADR 0001–0005 |
| 23. SOLID as needed, no anti-patterns | Per the code standard, sections 1 and 13 |
| 24. One developer, AI on subscription, Sonnet | The AI is the `claude -p` command on the author's subscription, model Sonnet |
| 25. Tests on a copy of the reference database | There is no reference yet: the tests run on a copy of the current database and never touch the working one (the assistant's reading, in the constitution). Version 1.4: a dry run is also only on a copy, by the copy marker (clarifications 27–29) |
| 27. The prototype is for ideas, the product is from scratch | The code of probe 017 is not carried into `src/`: neither the page, nor the AI requests, nor the SQL. The reconciliation rule is written in this spec in words. The probe moves to a copy of the database; the author's working layer belongs only to the product |

Articles 2, 4, 5, 7, 9 concern the game and the content; the spec does not change their behaviour. There are no divergences from the articles.

## Why

Probe 017 proved the loop, but its code is throwaway and unfit for the product (§74). Every next feature built on it is debt.

The spec provides the foundation of the product: a project in `src/` on the stack the author named, the author's-layer data model in code, a migration order that loses no data, tests — and the first scenario end to end through the API: question → route → knowledge → flight. The following specs put the new sky and the card on top of this contract.

## What is included

1. **The service project in `src/`** — layout, the command and query pipeline, endpoint registration, errors, settings: per ADR 0001, 0002, 0005 and the code standard.
2. **The author's-layer model in EF Core** — the thirteen tables of the `atlas` schema as they are in the database now. The draft tables and functions that the scenarios below need are described as read-only (ADR 0003).
3. **Moving the probe to its own copy of the database** (§74) — before the first migration. Without this, product migrations would change the schema the probe writes into.
4. **The first migration accepts the existing `atlas` schema.** It does not touch the author's data.
5. **The second migration — the tenth knowledge kind "fictional"** (`fictional`) in the `atlas.knowledge.kind` constraint: the rule was accepted in §51, the schema was not changed for it.
6. **Migration application order** — per the database standard, section 8: copy, check on the restored copy, a separate command.
7. **The API contract** — the endpoints below, an OpenAPI description and a `.http` request file with which the author checks the service. Over the description sits a Swagger UI page (§102); it is not part of the contract.
8. **Question** (scenarios 1 and 2): the length of the question is limited by a service setting (clarification 9а, §105); one call to the AI — an answer, a route, three next questions; names are reconciled with the database by the rule below; everything is recorded in one transaction. The AI answer is not tied to the connection (§60).
9. **Sky and knowledge** (3, 5, 7): the data of the author's sky; a knowledge item by number — name, kind, areas, the beginning of the article, the first ways and the card, if it is already written.
10. **Flight** (4, 8, 9): moving to a star and going back. The trail lives in the session on top of `IDistributedCache`; the visit is one row per star (ADR 0004, §52).
11. **Dry run** — the `dry=true` parameter on writing endpoints, and a setting under which an instance cannot write (§55).
12. **Tests** — whole scenarios on a copy of the database, the AI from recorded answers: per the code standard, section 12.

Version 1.3 adds (clarifications 17–25):

13. **The question submission id** — at the request of the sky (F001, clarification 18): a repeat with the same id does not call the AI a second time; the answer is found by the id after a dropped connection. The tenth address. Decision — ADR 0010.
14. **A code for every error** — 405, 415 and other framework responses get a stable `type` (TD-15, TD-21).
15. **Service messages from resources** — all B001 error texts move into resources under ADR 0009 (TD-19, article 15).
16. **The ways of a star with a card — only the card's links** (TD-20, article 11).
17. **One visit per star — enforced by the schema**, not by a check in the code (TD-17).
18. **The spec text brought in line with what was built** (TD-18): the database in a Windows service (ADR 0007), the content check at migration, the reconciliation rule for two edge cases, the dry-run criteria separated.
19. **Races and deadlines** (clarifications 17, 24, 25): the submission lock with the states «проверяю» (“checking”) and «выполняю» (“executing”); an end-to-end question deadline of 190 seconds that does not cut off the commit; `Cache-Control: no-store` on the lookup by submission id; a new name in two questions at once — one knowledge item; flights of one session — one at a time; the host filter answers 400 without a body (changes B002, section «Изменения в B002», “Changes to B002”).

Version 1.4 adds (clarifications 27–33; debts TD-42, TD-41, TD-40). The `atlas` schema does not change in it:

20. **A dry run only on a copy of the database** (TD-42; article 25, ADR 0002): a dry run — both `Atlas:ForceDry=true` and `dry=true` — is allowed only when the connected database carries the copy marker, the database comment set by `New-Copy.ps1` (the same one the tests check, criterion 3). An instance with `ForceDry` on a database without the marker does not start; a request with `dry=true` to such a database is refused before anything runs.
21. **Format characters in the question text** (TD-41): zero-width and other format characters (Cf) are removed, not replaced with a blank — in the question sent to the AI and stored, as already in the submission fingerprint. The same fingerprint means the same question for the AI.
22. **A repeat during a database failure while a commit's outcome is being settled** (TD-40): when a repeat's first database read fails, the submission lock decides — "executing" with the same fingerprint — 409, another — 422; no entry in the lock — an error, as now.

## What is intentionally not included

- **The screen.** The new sky on the ADR 0006 stack is a separate spec; the author will start it in a parallel session (§74). The product does not serve the probe's page.
- **The card** (scenario 6) and the AI's second verification pass. The product has no «написать карточку» ("write a card") endpoint. Cards the probe wrote before the move are shown by the product.
- **The full reconciliation rule:** candidates by link text and by spelling, the AI's judgment «то же, близкое или новое» (“the same, close or new”).
- **The draft loader as part of the product.** The draft and the derived tables (`draft.kind`, `draft.area*`, `draft.first_ways`) are still created by the scripts in `prototype/tools/`.
- **Model changes beyond the tenth kind:** areas, place and time in the author's layer, filling `atlas.knowledge.kind`, sources, merging knowledge items.
- **Search by name** (scenario 10) and **the list of questions as a screen** (11).
- **Phone, reference database, Redis, a real replica, CI.**

- **Version 1.4 does not take** TD-39 (the lookup by submission number checks only the number — it closes only together with the sky's contract, in a separate version with F001), the sky's part of TD-40 (what the sky does with a 500 from the lookup by number) and TD-36 (needs a probe on a separate PostgreSQL instance). Clarification 33.

## Behaviour

**Two databases.** The working database `atlas_probe` with the author's layer belongs to the product. Probe 017 moves to a copy — the database `atlas_proto` in the same PostgreSQL service (since 9 December a Windows service, ADR 0007; in versions up to 1.3 a container), with the schemas `atlas` and `draft`. From the move on, what is opened in the probe, including from the phone, does not enter the atlas (§74). The probe service, the sky artifact page and probe 022 keep working as before, only on the copy.

**The product service** listens on `127.0.0.1:5090`. The author checks it with a `.http` request file from `src/` (Visual Studio, Rider or VS Code) and the OpenAPI description; both live next to the code and change with it. The API documentation is the Swagger UI page `http://127.0.0.1:5090/swagger` (§102): it shows the same OpenAPI description, and each endpoint has a description, parameters, response codes and examples.

**Endpoints** (names and response shapes are in the OpenAPI description; here — what they do):

| Endpoint | What it does |
|---|---|
| `POST /api/questions` | Ask a question: an answer, a route, three next questions. Writes. An optional `Idempotency-Key` header — the submission id (version 1.3) |
| `POST /api/questions/{id}/next/{n}` | Ask the next question number `n` (1–3) from the answer to question `id`. Writes. The same `Idempotency-Key` header (version 1.3) |
| `GET /api/questions` | The questions asked, newest first, in pages |
| `GET /api/questions/{id}` | A question with its answer, route and next questions |
| `GET /api/questions/by-submission/{submissionId}` | A question by submission id: the same answer as `GET /api/questions/{id}`; while the answer is being written — 409 `question-in-progress` (version 1.3) |
| `GET /api/knowledge/{id}` | A knowledge item: name, kind, large areas and area-knowledge, the generality measure, the beginning of the article, the first ways with the kind of knowledge and the link family, how many ways remain in the fog, the card if written. For a star with a card the first ways are only the card's links (version 1.3) |
| `GET /api/sky` | The author's sky: question constellations (the route's knowledge items in order), visited stars, where the author stands; for each star — name, kind, large area, generality measure, whether it has been visited. A layer without questions — 200 with empty `constellations` and `stars` and `standingAt: null` (first entry, F001 1.2, clarification 6); this address never answers 404 |
| `GET /api/trail` | This session's trail: where the author stands and where they came from |
| `POST /api/trail/flights` | Flight to a star. The first entry writes a visit; the response says whether it is the first entry |
| `POST /api/trail/back` | Back to the previous star. Writes only the trail in the session |

- The author asks a question. A few seconds later the answer arrives, the route — knowledge items with numbers and the reconciliation outcome for each name — and three next questions.
- If the client dropped the connection while the AI was answering, the answer is still recorded; it is found by `GET /api/questions`, and from version 1.3 also by submission id (clarification 17).
- The AI did not answer or answered in the wrong shape — an error per the code standard (section 5), nothing is left in the database.
- A question longer than the limit set in the settings — error `invalid-input` (400), `detail` «Вопрос длиннее N знаков.» (“The question is longer than N characters.”); the AI is not called, nothing is left in the database.
- A flight to a star returns the knowledge item and the trail. The first entry into a star writes a visit; a repeated one adds nothing. The trail survives further requests of the same session and does not survive a service restart.
- In a dry run, a question and a flight execute and respond as usual, and nothing is left in the database.

**The reconciliation rule** — how names from the AI become knowledge items. The rule was chosen by the assistant (§41) with the author's addition about Wikidata synonyms (§58); the author may cancel it. It is written here because the probe's code is not carried into the product (article 27).

1. The name is cleaned: underscores become spaces, extra spaces are removed. Comparison is by the normal form `atlas.norm`, over the name registry of both layers: `draft.name` and `atlas.name`. A knowledge item merged into another is replaced by the one it was merged into.
2. From what is found, articles about a subject are taken (record kinds 0 and 4). If there are none — lists and dates (2 and 3).
3. Exactly one knowledge item with this title — **found** (`found`). Exactly one knowledge item at all, and its name is not only a Wikidata synonym — **found** if it is a title, otherwise **synonym** (`synonym`).
4. Nothing found — a new knowledge item «вне реестра» (“outside the registry”) is created, without a kind, with this name in `atlas.name` — **created** (`created`; §28).
5. The rest is decided last, when the unambiguous neighbours are known. Neighbours are the other knowledge items of the same route.
   - A knowledge item found only by a Wikidata synonym stays in the choice if a neighbour links to it (`draft.candidate` from the neighbour to it). The article's own links do not count: they lead to nodes like «Луна» ("Moon") and prove nothing. If none is left — **created**. If one is left and it was the only one — **synonym**.
   - Only a disambiguation page was found — the choice is among its meanings: where it links and the articles «название (…)» ("name (…)").
   - Of those that remain, the one with more links to neighbours in both directions is taken, and on a tie the one with the longer article — **ambiguous** (`ambiguous`).
6. Every outcome is written as a row in `atlas.reconciliation`, together with the AI call on which it was obtained.

**What changes in the working database.** By approving the spec, the author agrees to these changes to the `atlas` schema and to no others (version 1.0 — the first three; version 1.3 — the last two):

| Change | What happens to the data |
|---|---|
| A migration history table in the `atlas` schema | A new table, existing ones are untouched |
| Constraints and indexes get names per the database standard (section 2) | Renaming only, no recreation; rows are neither read nor written |
| The knowledge kind constraint allows `fictional` | The old constraint is replaced by a wider one; rows do not change |
| **Version 1.3, migration 3:** the visit index by knowledge `ix_visit_knowledge_id` becomes unique (name per the database standard, section 2, unchanged) | Rows do not change. In the working database on 11 December there are no repeats (7 rows, 7 different knowledge items); if a repeat appears before the migration, the migration refuses and names it, and deletes nothing |
| **Version 1.3, migration 4:** the question gets two columns: the submission id `submission_id uuid null` with a unique index, and the submission fingerprint `submission_fingerprint text null` (`v1:<hex>`, clarification 17), with a constraint «оба заполнены или оба пусты» (“both filled or both empty”) | New empty columns; the earlier rows get nothing, are not rewritten, and satisfy the constraint |

Before the probe moves and before every migration — a copy of the author's layer, verified by restoring; the migration is first applied to the restored copy. The probe's copy `atlas_proto` is not changed by product migrations.

## Use cases (version 1.4)

The §146 sections describe the changes of version 1.4 in this version; the behaviour before 1.4 is in the "Behaviour" section (clarification 32).

### UC-1. A dry run on the working database

- **Who and where:** the author or a check, on the PC or the phone — the sky with `?dry` or an `.http` request with `dry=true` — on an instance connected to a database without the copy marker (`product`, 5090, `atlas_probe`).
- **Start:** asks a question, flies to a star or presses "Back".
- **Main flow:** the service answers 403 `dry-run-forbidden` before any work: the AI is not called, the submission number is not remembered, the trail does not move. The sky shows the error's `detail`, as for any error (F001).
- **Other flows:** the same request without `dry` works as usual and writes. On a copy (`atlas_test`, `atlas_try`, `atlas_qa`) `dry=true` works as before (criterion 14). The marker cannot be read — 500 `unexpected`, the next request reads again.
- **Outcome:** nothing changed in the database, the `IDENTITY` numbers are untouched.

### UC-2. A check instance started on the wrong database

- **Who and where:** a session or the author starts an instance with `Atlas:ForceDry=true` (`product-test` and the like), and the connection string leads to a database without the copy marker.
- **Start:** startup.
- **Main flow:** the service reads the marker before accepting the first request; no marker — it logs the database name and the reason and exits with a non-zero code.
- **Other flows:** the marker cannot be read (the database is unavailable) — it does not start either.
- **Outcome:** the instance does not run, the database is untouched.

### UC-3. A repeated question while the database is unavailable

- **Who and where:** the author's sky repeats a question `POST` with the same submission number after a disconnect (F001, clarification 18); the original request lost its commit acknowledgement and waits for the outcome (clarification 17), and the primary database is unavailable at that moment.
- **Start:** the repeat arrives.
- **Main flow:** the repeat's database read fails — the service looks at the submission lock: the same fingerprint — 409 `question-in-progress`; the sky waits and asks again, as on any 409.
- **Other flows:** another text with the same number — 422 `submission-mismatch`; no entry in the lock — 500 `unexpected`, as now.
- **Outcome:** the AI is not called a second time; the number is not lost to a 500.

## Change of synchronous behaviour (version 1.4)

- `dry=true` on a writing endpoint on a database without the copy marker: was — runs and rolls back; now — 403 `dry-run-forbidden`, `title` «Пробный прогон запрещён», `detail` «Пробный прогон разрешён только на копии базы.»; nothing runs.
- Startup with `Atlas:ForceDry=true` on a database without the copy marker: was — starts; now — does not start, the reason is in the log.
- A question with a zero-width character inside a word («а\u200Bб»): was — the AI receives and the database stores «а б»; now — «аб», as in the fingerprint.
- A repeat of a question while a commit's outcome is being settled and the first database read fails: was — 500 `unexpected`; now — 409 or 422 from the lock.
- No new endpoints; the OpenAPI description gains the 403 `dry-run-forbidden` response on the writing endpoints.

## Change of asynchronous behaviour (version 1.4)

None (there is no event model yet).

## Acceptance criteria

Build and tests:

1. `dotnet build src/Atlas.slnx` finishes without errors and without warnings.
2. `dotnet test src/Atlas.slnx` passes. The output names the database the tests ran on, and it is not the working database.
3. Tests run with the working database's connection string refuse to run and write nothing. From version 1.3 — two checks before the first connection: the database name is exactly `atlas_test`, and the database carries the copy marker; a database `atlas_try` or `atlas_proto` with the same marker is a refusal.

Database:

4. The probe on the copy: the probe service on port 5080 opens the sky and records a flight into `atlas_proto`; no rows were added to `atlas_probe`.
5. `data\backup\` contains copies of the author's layer taken before the probe's move and before the migrations; `verify.ps1` passes on them. The migration runs with writing stopped: the product service and the probe are stopped. The check script prints, for each `atlas` table except the migration history, the row count and a fingerprint of the earlier columns (a hash of the rows in key order, only the columns that existed before the migration), «было — стало» ("was — became") — there are no discrepancies; separately — the new migration history rows, and that the new columns of the earlier rows are empty. (Before version 1.3 only the row count was compared.)
6. In pgAdmin, in the `atlas` schema of the working database, the migration history table is visible: after version 1.2 — two rows (`Baseline`, `FictionalKind`); after version 1.3 — four (the two more migrations of version 1.3: unique visits and the submission columns — one per change, database standard, section 8); the definition of the knowledge kind constraint contains `fictional`; from version 1.3 the index `ix_visit_knowledge_id` is unique, and `atlas.question` has both submission columns and a unique index of the submission id.
7. The schema created by the migrations on an empty database (with the draft — clarification 12) matches the `atlas` schema of the working database: the comparison script prints «различий нет» ("no differences"); both have the same migration history.

API, `http://127.0.0.1:5090/`, checked with the `.http` file. **From version 1.3 the writing criteria (9–11 and the new ones) are checked on a copy, not on the working database (article 25):** the instance `product-test-write`, `http://127.0.0.1:5093/`, database `atlas_try`; in the `.http` file — an address variable, 5093 by default; before the first writing request the launch log names the database `atlas_try`. Reading requests — on any instance. (Version 1.2 was accepted by the author on 5090 — §106.)

8. The OpenAPI description opens and names all ten endpoints (nine before version 1.3); the `.http` file has a request for each.
8а. In `/openapi/v1.json` every operation has a `summary`; every path and query parameter has a `description`; every response code has its own description, not the name of the HTTP code; every operation with a request body has a body example, and every 200 response has a response example (checked by a test next to the contract test). `GET /swagger/index.html` answers 200, and the page loads `/openapi/v1.json`; the author sees all the endpoints (nine; from version 1.3 ten, among them `GET /api/questions/by-submission/{submissionId}`; both `POST` question endpoints have the `Idempotency-Key` header) on the page with his own eyes at acceptance.
8б. The question length limit (clarification 9а). In `src/Atlas.Api/openapi/v1.json` `AskQuestionRequest.question` has `maxLength: 1000`; a build with `Atlas__Questions__MaxLength=500` in the environment keeps 1000. A service with the default value refuses a question of 1001 characters: 400 `invalid-input`, `detail` «Вопрос длиннее 1000 знаков.» (“The question is longer than 1000 characters.”). The test starts the service with `Atlas:Questions:MaxLength=500`: the description served says `maxLength: 500`; a question of 500 characters with a dry run is accepted; one of 501 — 400 `invalid-input`, `detail` «Вопрос длиннее 500 знаков.», the AI is not called, no new row in `atlas`. A service with `…=0` and with `…=10001` does not start; the error names `Atlas:Questions:MaxLength`.
9. The author asks a question not asked before: the answer, the route with knowledge numbers and reconciliation outcomes, and three next questions arrive. `GET` of that question returns the same; its constellation has appeared in `GET /api/sky`. The next question is asked via the `next` endpoint — one more constellation appears.
10. `GET /api/knowledge` for a knowledge item with a written card (for example, «Свет» ("Light")) returns the name, kind, areas, generality measure, the beginning of the article, the first ways, the number of ways in the fog, and the card's description and links. From version 1.3 the first ways of such an item are exactly the card's links, without those added by the rule; for an item without a card — by the rule, as before.
11. A flight to a star where the author has not been adds one row to `atlas.visit`, and the response says the entry is the first; a repeated one adds no rows, and the response says the entry is not the first. `GET /api/trail` shows where the author stands; `back` returns to the previous star.

Tests (on a copy of the database, the AI from recorded answers):

12. Dropped connection: the client cancels the question request while the AI is answering — the question is still recorded and visible in `GET /api/questions`.
13. The AI answered in the wrong shape — an error, and not a single new row in the `atlas` tables.
14. Dry run — two tests (before version 1.3 they were one criterion): (а) an instance with `Atlas:ForceDry=true`, requests without `dry`; (б) an ordinary instance, requests with `dry=true`. In both, the question and the flight respond as usual, and the contents of the `atlas` tables do not change.
15. Reconciliation rule: each point of the rule has a test with the expected outcome — found, synonym, Wikidata synonym with a neighbour and without, ambiguous, disambiguation page, created; from version 1.3 also a disambiguation page without meanings and a tie of candidates (clarification 22).

Version 1.3 (tests on a copy of the database, the AI from recorded answers; the requests also in `.http`):

15а. Submission id (clarification 17), for both `POST` question endpoints: two simultaneous requests with one `Idempotency-Key` and a slow fake AI — the AI is called once, one answer 200, the other 409 `question-in-progress`; a repeat after that — 200 with the same question id, the AI is not called, no rows added; likewise after a restart of the service. A repeat that differs only in spaces is the same question. The same id with other text, with another next question (another `n` or another `id`) or through another address — 422 `submission-mismatch`, the AI is not called, before the write and after it. A repeat of a recorded question after the length limit has been lowered below its length — 200. The client dropped the request — `GET /api/questions/by-submission/{id}` first 409, then 200; the transition from «пишется» ("being written") to «записан» ("recorded") with a controlled pause between the write and the release of the lock does not give 404. A collision of the unique index with the same command — 200, with another — 422. The AI did not answer — `GET` by id 404, a repeat calls the AI again. A dry run with a new id — the id is not remembered, `GET` afterwards — 404; with an id already recorded by an ordinary request — 200 with the recorded question (or 422 with another command), the AI is not called. An id that is not a UUID — 400 `invalid-input`. Without the header everything is as in version 1.2. Also — the lock (three requests with a controlled gate): A has recorded, B with other text has taken the freed lock, A's repeat — 200, `GET` — 200, not 409 or 422. The deadline (fake clock or a slow fake AI): 504, nothing in the database, `GET` 404, a repeat calls the AI; a lost commit acknowledgement — a repeat 409, then 200 or a new call. The `GET` answers by id (200, 404, 409) — `Cache-Control: no-store`. Texts in NFC and NFD, with zero-width characters — one submission; a record with the fingerprint `v1` is recognised also after the code counts new fingerprints as another version.

15б. Visit: two simultaneous first flights to one star **from two different sessions** (different cookies; within one session clarification 25 arranges them) — both answer 200 with this knowledge item and the trail; `atlas.visit` has one row; «первый вход» (“first entry”) — for exactly one of them.

15д. A new name in two questions at once (clarification 24), with a controlled gate — both AI answers and both reconciliations are ready before any write begins: two questions whose routes contain the same name, which is not in the database — one new knowledge item; one has the outcome `created`, the other `found`. Routes with two shared new names in reverse order — both questions are recorded, one knowledge item per name; the test also checks the order of the taken locks (ascending by key). One name in two spellings in one route — one knowledge item.

15е. Two races in one session (clarification 25), with a controlled gate between reading the trail and writing it: two simultaneous flights to different stars with one cookie — both 200; `GET /api/trail` shows both steps; `back` leads to the star of the first of the taken steps.

15ж. Host filter refusal: `Host: example.com` — 400 without a body, `nosniff`.

15в. Error codes (clarification 18): `PUT` on the question address — 405 `method-not-allowed` with the `Allow` header; `POST /api/questions` with `Content-Type: text/plain` — 415 `unsupported-media-type`; an unknown address — still 404 `not-found`; another framework error code reaching the common writer (for example, 413) — a `type` of the form `http-<code>`. For all of them `title` and `detail` are in Russian from resources; the body — per clarification 4 for any `Accept`. The host filter's response (400, B002) goes before the pipeline and does not get the B001 error body — it is checked separately, as in B002.

15г. Messages (clarification 19): the resource test (ADR 0009) passes, no message texts remain in the B001 code; the exception list of the test is empty; the error body writer accepts only message keys, not strings — English text cannot be assembled around the resources. The contract tests compare the field values of the body with the new Russian `title`.

Check:

16. The report of the `spec-reviewer` agent is attached: no divergences from the criteria, the standards, ADR 0001–0005 (from version 1.3 — 0001–0010) and the constitution, or each one is named. From version 1.3 — one more pass by the tester (§119): there are no open `blocker` or `major` bugs.

Version 1.4 (tests on a copy of the database, the AI from recorded answers; a database without the marker is played by substituting the marker read — the tests never go to an unmarked database, criterion 3):

17. An instance with `Atlas:ForceDry=true` whose database has no copy marker does not start: the log names the database and the reason, no request is served.
18. An ordinary instance, a database without the marker: every endpoint that takes `dry` (`POST /api/questions`, `POST /api/questions/{id}/next/{n}`, `POST /api/trail/flights`, `POST /api/trail/back`) with `dry=true` — 403 `dry-run-forbidden`; the AI is not called, no rows are added, the trail does not move, `GET` by submission number — 404. The same request without `dry` passes. On a database with the marker criterion 14 holds as before.
19. The question «а\u200Bб» (a zero-width character inside a word): the AI received «аб», the text «аб» is stored; a repeat of «аб» with the same submission number — 200, the same question, the AI called once.
20. A commit acknowledgement is lost, the outcome is being settled, and meanwhile a repeat's first database read fails (a gate): a repeat with the same text — 409 `question-in-progress`, with another — 422 `submission-mismatch`; the AI called once.

## Clarifications

The clarity check was passed on 9 December 2026 for version 0.2; after §74 the changed places were checked again. Everything below is the assistant's choice, the author may cancel it.

**Boundaries.**

1. In this spec the product serves the API, the OpenAPI description and the Swagger UI page; it has no other pages — it will start serving the sky's files under spec F001. **The API documentation is kept through Swagger (the author's decision, §102; version 1.0 said here «интерфейс не ставится» ("no interface is installed")).** The assistant's choice: the Swagger UI page reads the same `/openapi/v1.json` that is built at build time — it has no description of its own. Descriptions, parameters, response codes and examples come from the XML comments of the code (`<summary>`, `<param>`, `<response>`, `<example>`; the tags go into the code standard, §11а); if the OpenAPI generator does not take comments from endpoint methods in `Atlas.Application`, the descriptions are set with `.WithSummary` and `.WithDescription` in `Endpoint.cs`, and the choice is recorded in the standard. The contract (paths, `operationId`, response codes, schemas and their names) does not change; only `summary`, `description` and `example` are added to the OpenAPI description — by the TD-06 commit after the TD-05 comments. The package is only the Swagger UI interface under a free licence, with the version pinned exactly. If that Swagger UI version does not show OpenAPI 3.2 — a technical dispute, Fable decides, the plan records the choice; the description version can be lowered only by a new ADR, as that changes the contract. The page is open in all environments — the service listens only on this PC; on the working instance a call from the page without `dry=true` writes to the author's layer, like a `.http` request, so agents and testers open it only on instances with `Atlas:ForceDry=true` (§55). `.http` stays the way to check: the page does not replace the request file. (Version 1.2 adds `maxLength` for the question to the description as well — clarification 9а.)
2. The product listens on `127.0.0.1:5090`. The launch configuration is in the plan.
3. The nine endpoints are all that scenarios 1–5 and 7–9 need and that [spec F001](../frontend/F001-sky.en.md) listed (clarification 2): the sky goes only through this contract. If the sky needs more, this spec is changed, as a new version.

   **Generality measure** — how many articles link to the knowledge item (the number of `draft.candidate` rows pointing to it), as in the concept ([game design, the section on depth](../../concept/design-01-game-design.en.md)). **Ways in the fog** — the knowledge item's links from the draft that did not enter the first ways.

**Behaviour.**

4. Errors are `ProblemDetails` per the code standard (section 5), without extra fields: `type` is a stable error-kind code by which the client tells them apart; `detail` is human-readable text in Russian, which the sky shows as is (spec F001 asks for Russian text; the author's interface language is Russian, article 15).
5. The AI is waited for 180 seconds. No answer — 504, an answer in the wrong shape — 502; nothing in the database. A dry run calls the AI for real (it spends the subscription), except in `replay` mode.
6. The same question asked twice is two questions: a repeat is not merged.
7. The AI requests are written anew in `src/`, in English, the answer in Russian (article 15). The request version in `atlas.generation` is `product-1`: it shows which service recorded the answer. The AI answers recorded in `prototype/service/replay/` may be taken into the tests as data if they fit the new answer shape; the probe's code may not.
8. The transaction is opened only around the write: the call to the AI happens before it and outside it (§60). A dry run rolls back the same transaction.
9. A knowledge item «вне реестра» ("outside the registry") without an article is returned with an empty article and no ways until a card is written for it.
9а. **The question length limit is a service setting (the author's decision, §105).** The rest is the assistant's choice.
   - **Where and how it is set.** The setting `Atlas:Questions:MaxLength`. The default value is 1000, as in version 1.1; it is written in the code, and the repository's `appsettings.json` has no such line. The author changes the limit with the environment variable `Atlas__Questions__MaxLength` in the launch configuration, or with a line in `appsettings.json` on the author's PC, without committing it. The value is read at start; a new value takes effect after a restart. How it reaches the check and the OpenAPI description — in the plan.
   - **Bounds.** From 1 to 10 000; the upper bound is because the whole question goes into the request to the AI. A value outside the bounds — the service does not start; the error names `Atlas:Questions:MaxLength`.
   - **What is limited.** Only the author's question in `POST /api/questions`. The next questions are written by the AI, and the limit does not restrict their length.
   - **How it is counted.** The same way as the input box in a browser and `string.Length` in C#: emoji and rare signs count as two. The OpenAPI schema counts such signs as one, so for them the service is stricter than the schema; for ordinary text there is no difference. The text is counted as it arrived. The length is checked first, then emptiness: 2000 spaces with a limit of 1000 count as «слишком длинный» ("too long"). Cleaning the text after the check cuts nothing.
   - **Refusal.** A question that is too long — 400 `invalid-input`, `detail` «Вопрос длиннее N знаков.», where N is the limit. The refusal comes from the FluentValidation check, not from an attribute, so the length refusal changes `title` and `detail` (before, it was the general «Неверный запрос.» ("Bad request.")).
   - **One value in two places (§105).** The FluentValidation check and `maxLength` of the `question` property in the OpenAPI description take the value from the setting. The `[StringLength]` attribute with a number in the code goes: an attribute does not read settings. The field description does not name the number: the limit is only in `maxLength`. The code standard (section 6) and ADR 0008 (addendum 1) are changed in the same commit as the code: a length set by a setting is checked by a validator, not by an attribute.
   - **The description in the repository.** `src/Atlas.Api/openapi/v1.json` is written at build time with the default value: the build does not read the setting (how — in the plan). The contract test compares the file with the description of a service started with the default value; the environment variable on the PC does not affect it.
   - **What the sky sees.** The real limit of the running service is visible in the description it serves (`GET /openapi/v1.json`, the Swagger page) and in the `detail` of the refusal. The sky has no separate address or field with the limit: a question that is too long gets 400 `invalid-input`, and the sky shows `detail` as is (clarification 4). The sky holds its own input-box limit (now 1000, spec F001). So a setting above 1000 is not visible in the game until F001 changes its number; a lower setting — the sky shows the service's refusal. If the sky needs the number itself — a new version of this spec.
   - **The contract** changes in one thing: `AskQuestionRequest.question` gets `maxLength`. There are no new addresses and no new response fields.

**Data.**

10. **The probe's copy** — the database `atlas_proto` in the same PostgreSQL service as the working one (since 9 December a Windows service, ADR 0007; in versions up to 1.3 the container `atlas-pg-probe`): the schemas `atlas` and `draft`, the function `draft.first_ways` and the tables `draft.kind`, `draft.area*`; probe schemas are not copied. There is enough space on disk C (120 GB free, the draft is about 10 GB). The probe service gets a new connection string in its settings; the only change to the probe's code is that.
11. **Version 1.3:** the schema keeps one visit per star — a unique index by knowledge; the product writes a visit by an insert «при конфликте ничего не делать» ("on conflict do nothing") and learns from the number of inserted rows whether the entry is the first. (Before version 1.3 the schema had no such ban, and two simultaneous first flights in one service could write two rows — TD-17.)
12. **The first migration** (`Baseline`; made precise in version 1.3) creates the `atlas` schema exactly as it is in the working database: tables, constraints, indexes, comments, the function `atlas.norm`, the view `atlas.name_lookup`. On a database where the schema already exists, the apply command first compares the schema with the migration. No differences — it writes a row to the migration history and executes nothing. Differences — it refuses and prints them. How it is done: on a database with the probe's schema the apply command first renames the constraints and indexes to the standard names (clarification 13; an object is renamed only if `Baseline` has an object with the same definition under another name; rows are neither read nor written), then compares and writes the `Baseline` row; the second migration is `FictionalKind`, the third and fourth are the migrations of version 1.3 (visits; submission columns). The `atlas` schema refers to the draft only for reading, there are no foreign keys into `draft`; but the scenarios read `draft`, so a clean deployment on an empty database — first the draft with the scenarios from `prototype/tools/`, then the migrations.
13. **Constraint and index names** change per the database standard (section 2). After that the source of the `atlas` schema is the migrations; the probe 010 `schema.sql` remains history and describes the old names. The probe's copy keeps the old names: the probe does not rely on them (its `on conflict` names columns).
14. The migration history is the table `atlas.ef_migrations_history`. A migration sets `lock_timeout = 5s`; if it did not get the lock — a retry.

**Tests.**

15. The test database is a separate database in the same PostgreSQL service (ADR 0007), the same kind of copy as `atlas_proto`, but its own. How it is made and returned to its original state is in the plan. A test whose connection string names `atlas_probe` does not run: that is the «рабочая база» ("working database") of criterion 3. **Version 1.3:** a test runs only on a database named exactly `atlas_test` (code standard, section 12) **and** carrying the copy marker — a database comment that the copying script (`New-Copy.ps1`) sets; otherwise it refuses before the first connection. The marker is the same for all copies, so the name is checked separately: `atlas_try` and `atlas_proto` with the marker are a refusal; the working database under another name without the marker is also a refusal.

**Version 1.3.**

17. **The question submission id** (ADR 0010).
   - The sky gives each submission its own id — a UUID in the `Idempotency-Key` header of both `POST` question endpoints; the header is optional, without it everything is as in version 1.2 (clarification 6 stands: the same text twice — two questions). An id that is not a UUID — 400 `invalid-input`, `detail` «Номер отправки должен быть UUID.» (“The submission id must be a UUID.”).
   - The id is written to `atlas.question.submission_id` in the same transaction as the question; a unique index. Next to it — the **submission fingerprint** `submission_fingerprint`: a hash of one form of the command for both addresses (how it is computed — the next item). By it a repeat is recognised the same way before the write (the lock holds the same fingerprint) and after it, including after a restart. A cache does not fit: «на какую отправку какой вопрос» ("which question for which submission") is the truth of the author's layer, and under ADR 0004 a cache is never the source of truth.
   - **The fingerprint** is stored as text `v1:<64 hexadecimal characters>` — SHA-256 of the UTF-8 canonical form `own:<текст>` or `next:<id>:<n>`; a repeat computes the fingerprint by the version of the stored record, so moving to `v2` does not break the old records; the text is canonicalised: format characters (Cf, including zero-width ones) removed, then Unicode normalisation NFC, control characters (Cc) — a space, spaces collapsed, the edges trimmed; SHA-256 is taken of the form without `v1:` — the version lives only in the stored text; **without cutting to the length limit**. The canonical form is its own, not a cleaning before the write: a change of cleaning or of the limit does not change the fingerprint; a change of the form itself — a new version `v2`. Variants of one text in NFC and NFD, with invisible zero-width characters — one submission.
   - **Order:** first the parsing of the request form (the id — a UUID, the body — JSON), then the lookup of the id, and only for a new submission — the question's checks (length by the current limit and the rest). A recorded repeat is given even if the limit has been lowered since.
   - A repeat while the first is being written — 409 `question-in-progress` (it does not wait for the first: so the contract does not change when there are two services). A repeat after the write — 200, the recorded question, the AI is not called. The same id with another question (another text, another address or another next question) — 422 `submission-mismatch`. The AI did not answer — nothing is written, the id is free, a repeat calls the AI again.
   - `GET /api/questions/by-submission/{id}`: recorded — 200, the same answer as `GET /api/questions/{id}`; being written — 409 `question-in-progress`; absent — 404 `not-found`, `detail` «Вопроса с таким номером отправки нет.» (“There is no question with this submission id.”). The order of reading: first the lock, then the database — so the transition «пишется → записан» ("being written → recorded") does not give 404 (the lock is released after the write is committed). The 404 is an intermediate answer: the submission may not have arrived yet; the sky looks for the answer for the whole period of F001 (clarification 18, 200 seconds from the submission) and only then says «ответ не найден» ("answer not found").
   - The id, the fingerprint and the recorded question for checking a repeat and for the lookup by id are read **from the primary database**, not through the read entry (ADR 0002 counts on a replica for it).
   - The `GET /api/questions/by-submission/{id}` answers (200, 404, 409) carry `Cache-Control: no-store`: an intermediate 404 must not be cached.
   - **The end-to-end deadline** of any question (with an id and without it) — 190 seconds from the receipt of the request (the AI — up to 180, the rest — parsing, reconciliation, the write): if it is not reached before the commit starts — a rollback, a 504 answer `ai-timeout` (the same code as for a silent AI), the id is free. **The deadline does not cut off the commit:** a started `COMMIT` is carried through; if the acknowledgement of the commit is lost, the outcome is unknown — the lock stays «выполняю», the service re-reads the id from the primary database until the database answers, and only then releases the lock (recorded — repeats get 200; absent — the id is free); all this time a repeat gets 409, the AI is not called.
   - **The id leaves circulation only with a final outcome** — 200, or the `POST`'s own error answer. The sky's deadline (F001, clarification 18) is not final: after «ответ не найден» the sky sends a repeat of the same question **with the same id**; a new id — only for a question that the author has entered anew as new. The sky may give up before the service does (the deadlines count from different events, and each repeat of `POST` starts the service's deadline anew) — so the rule is about the id, not about deadlines. This is a request to F001; B001 fixes the server side.
   - **The lock distinguishes «проверяю» ("checking") and «выполняю» ("executing").** The capture sets a record «проверяю»; after a repeated lookup in the database the record becomes «выполняю» with the fingerprint. 409 and 422 from the lock are given only for a record «выполняю»; a record «проверяю» means «подождать» ("wait") — the second request waits for its outcome (one database read, milliseconds) and decides again. So a request with other text that has taken the freed lock does not shadow a question just recorded.
   - One AI call per id is held by the lock inside the service; the unique index is the last protection: a collision at the write — re-read the recorded question and compare the fingerprint, as for an ordinary repeat: matched — 200, not matched — 422, not 500.
   - **The guarantee holds for one instance of the service.** The lock lives in the process: with two instances the second does not see it (a repeat on it may call the AI, a `GET` may give 404 while the first is writing); the index still will not let two questions be written. A second instance is started only together with a shared lock (ADR 0010, «Когда пересматривать» — "When to revisit").
   - A dry run (`dry=true` and `Atlas:ForceDry=true` alike) does not remember a new id: a repeat after it is a new dry run, `GET` — 404. An id already recorded by an ordinary request is found by a dry run as by an ordinary repeat: 200 with the recorded question, or 422 with another command; the AI is not called. On a dry-run instance the sky will not find the answer after a dropped connection and will say «ответ не найден» — a dry run by definition leaves nothing.
   - The card's «write a card» button does not get an id: the card address is not in the product; the card's spec will take the same lock by the knowledge item's id.
18. **An error code for every error — for every error that passes the common error-body writer.** The fallback code `http-<code>` takes its texts from one pair of permanent keys (`http-error.title`, `http-error.detail`), the status is an argument; `type` is built without a lookup in the resources. The order of choosing `type`: application errors carry their own code (`ProblemCode`: `invalid-input`, `not-found`, `question-in-progress`, `submission-mismatch` and other tables in the code); framework responses — by status: an unknown address — 404 `not-found`, a parse error — `invalid-input`, 405 — `method-not-allowed` (the `Allow` header stays), 415 — `unsupported-media-type`, any other (413 and the like, including 409 and 422 not from the application) — `http-<code>`. The codes 409 and 422 are not assigned by status. The responses the framework gives before the pipeline — the host filter of B002: **from version 1.3 it answers 400 without a body** (`IncludeFailureMessage = false`), `nosniff` stays; the framework's English HTML that the service gave before is gone (article 15; this changes B002, clarification 8). The texts — in clarification 19.
19. **Service messages from resources, in Russian** (ADR 0009, article 15: the first language is Russian). All error `title` and `detail` values come from resources; from version 1.3 **the `title` is Russian too** (ADR 0009 left the translation of `title` to this version): each code has one `title` — «Неверный запрос» (`invalid-input`; earlier «Invalid input» and «Bad Request»), «Не найдено» (`not-found`; earlier «Not found» and «Not Found»), «Запрос с чужого сайта» (`forbidden-origin`), «Метод не разрешён» ("method not allowed"), «Неподдерживаемый тип тела» ("unsupported body type"), «Ответ ещё пишется» ("the answer is still being written"), «Номер отправки занят» ("the submission id is taken"), «Ошибка запроса» ("request error") (`http-<code>`), the other codes of the table — in Russian in the plan. The `detail` texts stay as before: «Адрес не принимает такой метод запроса.» ("The address does not accept this request method."), «Тело запроса должно быть JSON.» ("The request body must be JSON."), «Ответ на этот вопрос ещё пишется.» ("The answer to this question is still being written."), «Этот номер отправки уже занят другим вопросом.» ("This submission id is already taken by another question."), «Запрос отклонён (HTTP <код>).» ("The request was rejected (HTTP <code>)."). The `type` codes, the log and the API description stay in English. The error-body writer accepts message keys, not strings. `forbidden-origin` (403, B002) also gets a Russian `title` — this changes B002, clarification 7 («Forbidden origin»); the contract test checks all four fields of the 403. A client tells errors apart by `type`. **A request to F001:** show the service's `detail` as is for all codes — it carries the specifics (the length limit); F001 1.1 (what is included, item 13) now takes its own text by `type` first and hides the specifics. The acceptance of B001 1.3 does not depend on this F001 correction: B001 checks the response body.
20. **The ways of a star with a card.** For a star with a card the first ways are only the card's links, in their order; the ways by the rule (`draft.first_ways`) are not added, even if there are fewer than twelve links. The ways in the fog are the draft's links not included in the card's links. For a star without a card — as in version 1.2.
21. **Criterion 14 separated:** `Atlas:ForceDry=true` and `dry=true` are two different mechanisms, each checked by its own test.
22. **The reconciliation rule, two edge cases** (the assistant's choice, as done): a disambiguation page with no meanings — the choice is among the found pages themselves, by item 5; a tie of candidates by links and article length is decided by the smaller knowledge item number — the choice is repeated identically at every run.
24. **A new name in two questions at once.** Two simultaneous questions whose routes contain the same name, which is not in the database, lead to one knowledge item. The write rechecks all new names of the question under short transaction locks by the normal form of the name (`pg_advisory_xact_lock`, only for the time of the write, not for the time of the AI); **all the locks are taken at once at the beginning of the write, in ascending order of the key** — so opposing routes «А, Б» and «Б, А» do not wait for each other in a circle. The second one sees the knowledge item created by the first, and its outcome is `found`. Within one question new names are also grouped by the normal form: «Квантовая пена» and «квантовая пена» in one route — one new knowledge item.
25. **Flights of one session — one at a time.** Changes to the trail of one session (flight, back) are performed one at a time: a lock per session inside the service; the second flight starts from the star the first one led to. Two simultaneous flights from «А» to «Б» and to «В» — the trail «А → Б → В» in the order in which the lock took them, `back` returns to the penultimate star, not to «А». The guarantee is one instance, as in clarification 17.
23. **The question length limit** is counted in UTF-16 units, and `maxLength` in OpenAPI — in characters (clarification 9а): for emoji the service is stricter than the schema. It stays so; the sky keeps its own input-box limit.

**Words.**

16. «Сервис продукта» ("product service") — the service in `src/`; «сервис пробы» ("probe service") — `prototype/service/`; «копия пробы» ("probe's copy") — the database `atlas_proto`. They are not added to the glossary: these are words of this spec, not of the subject domain.
26. **The clarity check of version 1.3** (11 December; Opus; the blind GPT check was not run this time — the daily limit; two GPT checks and the Fable review had already passed; the repeat of GPT after the reset — TD-22). Three points of unclarity were found, all technical, and resolved (the assistant's choice, the author may cancel it):
   - How long a request that sees «проверяю» in the lock waits: up to 5 seconds, then 409 `question-in-progress` — «проверяю» lasts one database read; longer means the database is slowing down.
   - Which code a question gets if it does not fit in the end-to-end deadline after the AI's answer (the reconciliation or the write dragged on): the same 504 `ai-timeout` — the sky acts the same way («ответ не пришёл, можно повторить тем же номером» — “the answer did not come, you can repeat with the same id”); the `detail` from the resources is common: «Ответ не успел прийти вовремя.» ("The answer did not arrive in time.").
   - The size: the spec has more than ten criteria, but this is the skeleton of the whole service, its boundaries and size were decided by the author (§74); version 1.3 adds criteria 15а–15ж to the earlier ones, and they are not split into a new spec.

**Version 1.4** (15 December 2026; the assistant's choice, §41 and §88, the author may cancel):

27. **What a copy is.** The copy marker is the database comment exactly «copy of atlas_seed made by New-Copy.ps1», with no `Trim` and no case change, as in the tests (`WorkingDatabaseGuard.CheckMark`). The service does not check the database name: there are several copies (`atlas_test`, `atlas_try`, `atlas_qa`). Only `New-Copy.ps1` sets the marker; the working database `atlas_probe`, `atlas_seed` and the prototype's copy `atlas_proto` do not have it (checked on 15 December). The check lives in the service, not only in the test assembly.
28. **When it is checked.** An instance with `ForceDry` reads the marker at startup, before accepting requests. An ordinary instance reads it on the first request with `dry=true` and keeps the answer until restart; a failed read is not kept — that request gets 500 `unexpected`, the next one reads again. A marker set or removed while running is seen after a restart.
29. **The refusal is 403 `dry-run-forbidden`** before any work of the command: before input validation, the submission lock and the AI — in the dry-run pipeline step (code standard, §10). Every endpoint that takes `dry` is refused, "Back" too, which writes only the trail: one rule is simpler than an exception. The texts come from resources (ADR 0009).
30. **TD-41.** Format characters are removed in `HumanText.Clean` — both in the text for the AI and in the stored question. The fingerprint rule does not change, the version stays `v1`: earlier questions keep their fingerprint. Control (Cc) and white-space characters still become a blank.
31. **TD-40, the service's side only.** A failed first database read on a repeat — the lock decides; no entry in the lock — 500, as now. What the sky does on a 500 from the lookup by number (today it drops the number, F001, clarification 18) is a question for the sky's spec; passed on through «Управление разработкой».
32. **The §146 sections** (use cases, synchronous, asynchronous) describe only the changes of 1.4 in this version; the earlier behaviour is in "Behaviour". Rewriting an accepted text to the template for three changes is a needless risk.
33. **Not in 1.4.** TD-39: the lookup by number checks only the number, and a client that reused a number with another text or lost a 422 answer can get another question's answer; it closes only together with the sky's contract (a lookup that checks the fingerprint, or a repeated `POST`) — in a separate version with F001. TD-36 needs a probe on a separate PostgreSQL instance.
34. **The clarity check of version 1.4** (15 December; Opus; the blind GPT check — after the daily cap resets, as «Управление разработкой» asked). Found and settled here: what counts as a copy (27), when the marker is read and what happens on a failure (28), the refusal code and its place in the pipeline (29), whether the fingerprint version changes (30), where the service's side of TD-40 ends (31), how the §146 template fits an accepted spec (32). Criteria 17–20 are tests on a copy, each one action and one expected result. No rule-level questions; one place the author may cancel — "Open questions".

## Changes to B002

Version 1.3 changes two places of the approved B002 (the history line in B002 — when B001 1.3 is approved):

- clarification 7: the `title` of the 403 `forbidden-origin` response — «Запрос с чужого сайта» ("A request from a foreign site") instead of «Forbidden origin» (clarification 19 here);
- clarification 8: the host filter answers 400 without a body instead of the framework's standard English text (clarification 18 here).

## Open questions

**Version 1.4 — no questions for the author.** One place he may cancel: `?dry` on the working instance (`product`, 5090) is now refused with 403. ADR 0002 and F001 criterion 11 require it (a dry run — "on an instance that writes to a copy of the database"); looking at the working sky without writing is another mode (for example, a read-only instance) and another spec.

**There are no questions for the author.** He decided the boundaries and size in §74. Version 1.3 raises no questions of the rule level: everything in it is the assistant's and the architect's choice (ADR 0010) under §88, or the execution of the author's decisions (§114).

**By approving the spec, the author agrees** to three changes to the `atlas` schema of the working database (the table in the «Поведение» section, “Behaviour”, §35) and to the probe moving to the copy `atlas_proto`. **By approving version 1.3** — also to two more changes (two migrations): the visit index becomes unique; the question gets two columns (the submission id and the fingerprint), a unique index of the id, and a constraint «оба заполнены или оба пусты» (“both filled or both empty”); both — after a verified copy of the author's layer, first on the restored copy. **And to two changes of the approved B002** (section «Изменения в B002», “Changes to B002”).

**The assistant's choices made while preparing the draft:**

- The working database keeps the name `atlas_probe` until the author decides on a reference database (§67): renaming a database is an extra risk for the sake of a name.
- The order of the next specs: the new sky (the author is starting it in parallel, §74) → the card → the draft loader.

## Version history

| Version | Date | What changed | Status |
|---|---|---|---|
| 0.1 | 09.12.2026 | First draft | draft |
| 0.2 | 09.12.2026 | Clarity check: 14 clarifications — the assistant's choice; one question to the author — boundaries and size | draft |
| 0.3 | 09.12.2026 | Per §74: API only with its own contract, without the probe's page; the reconciliation rule is written in the spec; the probe moves to the database copy `atlas_proto`; the contract is aligned with what spec F001 asks for; 16 criteria instead of 19; no questions for the author | draft |
| 0.3.1 | 09.12.2026 | The spec moved to `docs/specs/backend/` and is called B001; the sky spec is F001 (§78). Behaviour did not change | draft |
| 1.0 | 09.12.2026 | Approved by the author: «апрув спеки. продолжаем» (“spec approved, we continue”). Together with it — agreement to three changes to the `atlas` schema of the working database and to the probe moving to the copy `atlas_proto` | approved |
| 1.1 | 09.12.2026 | Per §102: the API documentation goes through Swagger. Clarification 1 no longer forbids an interface: a Swagger UI page over the same OpenAPI description, descriptions, parameters, codes and examples from XML comments; new criterion 8а checks the descriptions and the page. The contract, responses and `.http` do not change; descriptions and examples are added to `v1.json` — the sky session regenerates `types.gen.ts` (`npm run api`) in its own commit. Approved by the author: «апрув спеки» ("spec approved") (§103) | approved |
| 1.2 | 09.12.2026 | Per §105: the question length limit is the service setting `Atlas:Questions:MaxLength` (default 1000, from 1 to 10 000), not a number in the code; closes TD-16 for the question length. The FluentValidation check and `maxLength` in the OpenAPI description take the value from the setting; a question that is too long gets 400 `invalid-input` with the limit in `detail`. Clarification 9а, criterion 8б. Contract: `AskQuestionRequest.question` gets `maxLength`; `v1.json` in the repository shows the default value. The sky keeps its own input-box limit (F001); a setting above 1000 is not visible in the game until F001 changes it. Clarity check — the assistant; blind review by Fable (GPT over its daily cap), 10 findings applied. Approved by the author: «апрув» ("approve") (§106) | approved |
| 1.2 | 09.12.2026 | Accepted by the author: «смотрел уже, апрув» ("I've already looked, approve") (§106) — the `/swagger` page (criterion 8а), criteria 9–11 with the `.http` file. Criterion 8б checked by tests after the 1.2 code (511fac3, 3aceee7; 156 tests); code review by Fable, not checked by GPT (cap) | accepted |
| 1.3 | 11.12.2026 | Draft; two blind GPT checks (19 findings, 18 accepted, one rejected — article 11, see the constitution check) and a Fable review instead of a third (10 findings, all accepted: the rule «номер выходит из оборота только с окончательным исходом» ("the id leaves circulation only with a final outcome"), the deadline does not cut off the commit, the fingerprint with a version, gates in the race criteria, codes 409/422 only from the application, section «Изменения в B002»). After the first check: `title` in Russian for all codes (article 15), the submission fingerprint next to the id, the order of checks, the lookup by id — first the lock, 404 intermediate, the guarantee for one instance, the dry run with a recorded id, the migration history as done, the content check of the earlier columns with writing stopped, a new name in two questions at once — one knowledge item. The question submission id (`Idempotency-Key`, `submission_id`, the tenth address; ADR 0010) — a request of the sky, F001 clarification 18; the `type` code of every error (405, 415, `http-<код>`); messages from resources (ADR 0009, article 15); the ways of a star with a card — only the card's links (article 11); the unique visit index; the text brought in line with what was built: the Windows service, the content check at migration, acceptance and renames — separate steps, the test copy marker, the reconciliation rule in two edge cases, the dry run in two tests. Closes TD-17, TD-18, TD-19 (B001 texts), TD-20, TD-21, part of TD-15. Two new changes to the `atlas` schema | draft |
| 1.2 | 10.12.2026 | Changed by spec B002 1.0 (§113): addresses (https on the home address as well), Swagger and the API description only on this PC, a 403 `forbidden-origin` response on writing operations, the service serves the sky's files and the root certificate, compression and `nosniff` on responses. B001 itself is not edited — see the section «Изменения в B001» ("Changes to B001") of spec B002 | accepted |
| 1.3 | 11.12.2026 | Approved by the author (§126: «дай почитаю. ссылки плз» ("let me read it, links please"), then «утверждаю» ("I approve"); the text 0133f80 was read; that one word refers to B001 1.3 and B002 1.1 — the reading of «Управление разработкой» (the product-owner session), the author may correct it). Together with it — agreement to two changes to the `atlas` schema in two migrations and to two changes of B002 | approved |
| 1.3 | 11.12.2026 | Changed by spec B002 1.1 (§126): the home address is `http://`, no root file | approved |
| 1.3.1 | 11.12.2026 | Editorial, at the plan (architect): the fingerprint type in the table «Что меняется в рабочей базе» is `text` (`v1:<hex>`), as in clarification 17 and ADR 0010 addendum 3, not `bytea`; canonicalisation refined so that criterion 15а holds for a zero-width character inside a word too: format characters are removed, not replaced by a space; the hash is of the form without the version prefix. The assistant's choice before the first fingerprint is written, the author may cancel; nothing changes for the author | approved |
| 1.3.2 | 11.12.2026 | Wording only (at the sky session's request): `GET /api/sky` on a layer without questions — 200 with empty lists and `standingAt: null`, never 404; the service already works this way, behaviour unchanged | approved |
| 1.3.3 | 11.12.2026 | Editorial, after Fable's review of wave 2: format characters are removed before NFC (otherwise «е» + a zero-width character + U+0308 would not match «ё»); the id in `GET /api/questions/by-submission/{submissionId}` is parsed like the `Idempotency-Key` header: not a UUID in «D» form — 400 `invalid-input`. The assistant's choice before the first fingerprint is written in the working database, the author may cancel; nothing changes for the author | approved |
| 1.3.3 | 11.12.2026 | Accepted by the author: «принмаю» (§144) — on the tester's pass (T29–T37 with no bugs), the `spec-reviewer` report and the migration of the working database between two verified backups. Code review by Fable and `spec-reviewer`; not checked by GPT (cap), re-check in TD-22 | accepted |
| 1.4 | 15.12.2026 | Draft: a dry run only on a copy of the database (TD-42), format characters removed in the text for the AI too (TD-41), a repeat during a database failure while a commit's outcome is being settled is decided by the lock (TD-40); §146 sections for the changes of 1.4; clarity check — clarification 34; not checked by GPT (cap) | draft |
