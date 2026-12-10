# Spec B001 — data model and service skeleton

- **Version:** 1.2
- **Status:** accepted
- **Date:** 9 December 2026
- **Russian version:** [`B001-data-model-and-service-skeleton.ru.md`](B001-data-model-and-service-skeleton.ru.md) — the author reads and approves the Russian one

Basis — the author's words: "the PoC seems to have proven itself. I like it" (discussion 2, §62), "time to get ready for the first spec" (§63), "Write the spec" (§71), "let's write the service from scratch. our prototype is not fit" (§74). The author set the boundaries of the spec in §74: API only, the probe moves to its own copy of the database, the "question" scenario is here.

## Related documents

The spec relies on them and does not retell them.

- Service structure: [ADR 0001](../../adr/0001-backend-application-shape.en.md), [0002](../../adr/0002-mediator-and-cqrs.en.md), [0003](../../adr/0003-data-access-ef-core.en.md), [0004](../../adr/0004-distributed-cache.en.md), [0005](../../adr/0005-mediator-library-license.en.md).
- Standards: [service code](../../code-design/backend.en.md), [database schema](../../db-design/standards.en.md). The author has not read them yet (§74); if the author edits them on reading, the plan follows the edited versions.
- Model: [table schema, proposal 02](../../concept/model-02-table-schema.en.md); checked by probes [010](../../probes/010-schema-in-database.en.md) and [017](../../probes/017-service-skeleton.en.md).
- Words and scenarios: [glossary](../../analysis/glossary.ru.md) (Russian), [version 1 scenarios](../../analysis/use-cases.ru.md) (Russian) — scenarios 1–5 and 7–9 are covered here, without a screen: their steps are carried out by API requests.
- Prohibitions when working with the database: `CLAUDE.md`, section «Данные в базе терять нельзя» ("Data in the database must not be lost").

## Constitution check

| Article | How the spec follows it |
|---|---|
| 1. Version 1 is for the author only | No users, no sign-in, no permissions |
| 3. The next interesting thing is ready in advance | Three next questions come with the answer |
| 6. The whole graph is not shown at once | The API returns the author's sky — their questions and visited stars — and the neighbours of one star, not the whole graph |
| 8. Local application, phone over the home network | In this spec the product listens only on this PC: the firewall is not changed. The probe on its own copy of the database is what opens from the phone (§74). The product goes onto the network together with the new sky |
| 10. Content is created by AI, and this is visible | Every AI answer is recorded in `atlas.generation`; its verification level is "created by AI", and the API returns this level with the answer |
| 11. Wikidata is the passport, the AI builds the graph | The AI writes the route itself, then the named knowledge items are reconciled with the database (§37) |
| 12. The author is not asked constantly | Reconciliation runs without the author; there are no "awaiting review" queues |
| 13. Data must not be lost | A copy of the author's layer before the probe moves and before every migration; a migration is first run on the restored copy; row counts are compared before and after |
| 14. Two layers; a knowledge number is issued once | Migrations own only the `atlas` schema; the product only reads the draft; knowledge numbers do not change |
| 15. Language | Code, schema, comments and the API description are English, and so are the examples in the API description; the atlas content in the examples is Russian |
| 16. Documents in two versions | The English version of the spec comes after approval |
| 20. Spec, plan, tasks | Code in `src/` starts after this spec is approved and the author's word on the plan |
| 22. Service stack | The stack named by the author, per ADR 0001–0005 |
| 23. SOLID as needed, no anti-patterns | Per the code standard, sections 1 and 13 |
| 24. One developer, AI on subscription, Sonnet | The AI is the `claude -p` command on the author's subscription, model Sonnet |
| 25. Tests run on a copy of the reference database | There is no reference yet: tests run on a copy of the current database and never touch the working one (the assistant's reading, in the constitution) |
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
8. **Question** (scenarios 1 and 2): the length of the question is limited by a service setting (clarification 9a, §105); one call to the AI — an answer, a route, three next questions; names are reconciled with the database by the rule below; everything is recorded in one transaction. The AI answer is not tied to the connection (§60).
9. **Sky and knowledge** (3, 5, 7): the data of the author's sky; a knowledge item by number — name, kind, areas, the beginning of the article, the first ways and the card, if it is already written.
10. **Flight** (4, 8, 9): moving to a star and going back. The trail lives in the session on top of `IDistributedCache`, the visit is one row per star (ADR 0004, §52).
11. **Dry run** — the `dry=true` parameter on writing endpoints, and a setting under which an instance cannot write (§55).
12. **Tests** — whole scenarios on a copy of the database, the AI from recorded answers: per the code standard, section 12.

## What is intentionally not included

- **The screen.** The new sky on the ADR 0006 stack is a separate spec; the author will start it in a parallel session (§74). The product does not serve the probe's page.
- **The card** (scenario 6) and the AI's second verification pass. The product has no "write a card" endpoint. Cards the probe wrote before the move are shown by the product.
- **The full reconciliation rule:** candidates by link text and by spelling, the AI's judgment "same, close or new".
- **The draft loader as part of the product.** The draft and the derived tables (`draft.kind`, `draft.area*`, `draft.first_ways`) are still created by the scripts in `prototype/tools/`.
- **Model changes beyond the tenth kind:** areas, place and time in the author's layer, filling `atlas.knowledge.kind`, sources, merging knowledge items.
- **Search by name** (scenario 10) and **the list of questions as a screen** (11).
- **Phone, reference database, Redis, a real replica, CI.**

## Behaviour

**Two databases.** The working database `atlas_probe` with the author's layer belongs to the product. Probe 017 moves to a copy — the database `atlas_proto` in the same container with the schemas `atlas` and `draft`. From the move on, what is opened in the probe, including from the phone, does not enter the atlas (§74). The probe service, the sky artifact page and probe 022 keep working as before, only on the copy.

**The product service** listens on `127.0.0.1:5090`. The author checks it with a `.http` request file from `src/` (Visual Studio, Rider or VS Code) and the OpenAPI description; both live next to the code and change with it. The API documentation is the Swagger UI page `http://127.0.0.1:5090/swagger` (§102): it shows the same OpenAPI description, and each endpoint has a description, parameters, response codes and examples.

**Endpoints** (names and response shapes are in the OpenAPI description; here — what they do):

| Endpoint | What it does |
|---|---|
| `POST /api/questions` | Ask a question: an answer, a route, three next questions. Writes |
| `POST /api/questions/{id}/next/{n}` | Ask the next question number `n` (1–3) from the answer to question `id`. Writes |
| `GET /api/questions` | The questions asked, newest first, in pages |
| `GET /api/questions/{id}` | A question with its answer, route and next questions |
| `GET /api/knowledge/{id}` | A knowledge item: name, kind, large areas and area-knowledge, the generality measure, the beginning of the article, the first ways with the kind of knowledge and the link family, how many ways remain in the fog, the card if written |
| `GET /api/sky` | The author's sky: question constellations (the route's knowledge items in order), visited stars, where the author stands; for each star — name, kind, large area, generality measure, whether it has been visited |
| `GET /api/trail` | This session's trail: where the author stands and where they came from |
| `POST /api/trail/flights` | Flight to a star. The first entry writes a visit; the response says whether it is the first entry |
| `POST /api/trail/back` | Back to the previous star. Writes only the trail in the session |

- The author asks a question. A few seconds later the answer arrives, the route — knowledge items with numbers and the reconciliation outcome for each name — and three next questions.
- If the client dropped the connection while the AI was answering, the answer is still recorded; it is found by `GET /api/questions`.
- The AI did not answer or answered in the wrong shape — an error per the code standard (section 5), nothing is left in the database.
- A question longer than the limit set in the settings — error `invalid-input` (400), `detail` «Вопрос длиннее N знаков.»; the AI is not called, nothing is left in the database.
- A flight to a star returns the knowledge item and the trail. The first entry into a star writes a visit; a repeated one adds nothing. The trail survives further requests of the same session and does not survive a service restart.
- In a dry run, a question and a flight execute and respond as usual, and nothing is left in the database.

**The reconciliation rule** — how names from the AI become knowledge items. The rule was chosen by the assistant (§41) with the author's addition about Wikidata synonyms (§58); the author may cancel it. It is written here because the probe's code is not carried into the product (article 27).

1. The name is cleaned: underscores become spaces, extra spaces are removed. Comparison is by the normal form `atlas.norm`, over the name registry of both layers: `draft.name` and `atlas.name`. A knowledge item merged into another is replaced by the one it was merged into.
2. From what is found, articles about a subject are taken (record kinds 0 and 4). If there are none — lists and dates (2 and 3).
3. Exactly one knowledge item with this title — **found** (`found`). Exactly one knowledge item at all, and its name is not only a Wikidata synonym — **found** if it is a title, otherwise **synonym** (`synonym`).
4. Nothing found — a new knowledge item "outside the registry" is created, without a kind, with this name in `atlas.name` — **created** (`created`; §28).
5. The rest is decided last, when the unambiguous neighbours are known. Neighbours are the other knowledge items of the same route.
   - A knowledge item found only by a Wikidata synonym stays in the choice if a neighbour links to it (`draft.candidate` from the neighbour to it). The article's own links do not count: they lead to nodes like "Луна" ("Moon") and prove nothing. If none is left — **created**. If one is left and it was the only one — **synonym**.
   - Only a disambiguation page was found — the choice is among its meanings: where it links and the articles "name (…)".
   - Of those that remain, the one with more links to neighbours in both directions is taken, and on a tie the one with the longer article — **ambiguous** (`ambiguous`).
6. Every outcome is written as a row in `atlas.reconciliation`, together with the AI call on which it was obtained.

**What changes in the working database.** By approving the spec, the author agrees to these three changes to the `atlas` schema and to no others:

| Change | What happens to the data |
|---|---|
| A migration history table in the `atlas` schema | A new table, existing ones are untouched |
| Constraints and indexes get names per the database standard (section 2) | Renaming only, no recreation; rows are neither read nor written |
| The knowledge kind constraint allows `fictional` | The old constraint is replaced by a wider one; rows do not change |

Before the probe moves and before every migration — a copy of the author's layer, verified by restoring; the migration is first applied to the restored copy. The probe's copy `atlas_proto` is not changed by product migrations.

## Acceptance criteria

Build and tests:

1. `dotnet build src/Atlas.slnx` finishes without errors and without warnings.
2. `dotnet test src/Atlas.slnx` passes. The output names the database the tests ran on, and it is not the working database.
3. Tests run with the working database's connection string refuse to run and write nothing.

Database:

4. The probe on the copy: the probe service on port 5080 opens the sky and records a flight into `atlas_proto`; no rows were added to `atlas_probe`.
5. `data\backup\` contains copies of the author's layer taken before the probe's move and before the migrations; `verify.ps1` passes on them. The row count in each of the thirteen `atlas` tables is the same before and after the migrations: the check script prints a "was — became" table, there are no discrepancies.
6. In pgAdmin, in the `atlas` schema of the working database, the migration history table is visible with two rows; the definition of the knowledge kind constraint contains `fictional`.
7. The schema created by the migrations on an empty database matches the `atlas` schema of the working database: the comparison script prints "no differences".

API, `http://127.0.0.1:5090/`, checked with the `.http` file:

8. The OpenAPI description opens and names all nine endpoints; the `.http` file has a request for each.
8a. In `/openapi/v1.json` every operation has a `summary`; every path and query parameter has a `description`; every response code has its own description, not the name of the HTTP code; every operation with a request body has a body example, and every 200 response has a response example (checked by a test next to the contract test). `GET /swagger/index.html` answers 200 and the page loads `/openapi/v1.json`; the author sees the nine endpoints on the page with their own eyes at acceptance.
8b. The question length limit (clarification 9a). In `src/Atlas.Api/openapi/v1.json`, `AskQuestionRequest.question` has `maxLength: 1000`; a build with `Atlas__Questions__MaxLength=500` in the environment keeps 1000. A service with the default value refuses a question of 1001 characters: 400 `invalid-input`, `detail` «Вопрос длиннее 1000 знаков.». The test starts the service with `Atlas:Questions:MaxLength=500`: the description served says `maxLength: 500`; a question of 500 characters with a dry run is accepted; one of 501 — 400 `invalid-input`, `detail` «Вопрос длиннее 500 знаков.», the AI is not called, no new row in `atlas`. A service with `…=0` and with `…=10001` does not start; the error names `Atlas:Questions:MaxLength`.
9. The author asks a question not asked before: the answer, the route with knowledge numbers and reconciliation outcomes, and three next questions arrive. `GET` of that question returns the same; its constellation has appeared in `GET /api/sky`. The next question is asked via the `next` endpoint — one more constellation appears.
10. `GET /api/knowledge` for a knowledge item with a written card (for example, «Свет» ("Light")) returns the name, kind, areas, generality measure, the beginning of the article, the first ways, the number of ways in the fog, and the card's description and links.
11. A flight to a star where the author has not been adds one row to `atlas.visit`, and the response says the entry is the first; a repeated one adds no rows, and the response says the entry is not the first. `GET /api/trail` shows where the author stands; `back` returns to the previous star.

Tests (on a copy of the database, the AI from recorded answers):

12. Dropped connection: the client cancels the question request while the AI is answering — the question is still recorded and visible in `GET /api/questions`.
13. The AI answered in the wrong shape — an error, not a single new row in the `atlas` tables.
14. Dry run: on an instance with the dry-run setting and with `dry=true`, a question and a flight respond as usual, and the row count in the `atlas` tables does not change.
15. Reconciliation rule: each point of the rule has a test with the expected outcome — found, synonym, Wikidata synonym with a neighbour and without, ambiguous, disambiguation page, created.

Review:

16. The report of the `spec-reviewer` agent is attached: no divergences from the criteria, the standards, ADR 0001–0005 and the constitution, or each one is named.

## Clarifications

The clarity check was passed on 9 December 2026 for version 0.2; after §74 the changed places were checked again. Everything below is the assistant's choice, the author may cancel it.

**Boundaries.**

1. In this spec the product serves the API, the OpenAPI description and the Swagger UI page; it has no other pages — it will start serving the sky's files under spec F001. **The API documentation is kept through Swagger (the author's decision, §102; version 1.0 said here "no interface is installed").** The assistant's choice: the Swagger UI page reads the same `/openapi/v1.json` that is built at build time — it has no description of its own. Descriptions, parameters, response codes and examples come from the XML comments of the code (`<summary>`, `<param>`, `<response>`, `<example>`; the tags go into the code standard, §11a); if the OpenAPI generator does not take comments from endpoint methods in `Atlas.Application`, the descriptions are set with `.WithSummary` and `.WithDescription` in `Endpoint.cs`, and the choice is recorded in the standard. The contract (paths, `operationId`, response codes, schemas and their names) does not change; only `summary`, `description` and `example` are added to the OpenAPI description — by the TD-06 commit after the TD-05 comments. The package is only the Swagger UI interface under a free licence, with the version pinned exactly. If that Swagger UI version does not show OpenAPI 3.2 — a technical dispute, Fable decides, the plan records the choice; the description version can be lowered only by a new ADR, as that changes the contract. The page is open in all environments — the service listens only on this PC; on the working instance a call from the page without `dry=true` writes to the author's layer, like a `.http` request, so agents and testers open it only on instances with `Atlas:ForceDry=true` (§55). `.http` stays the way to check: the page does not replace the request file. (Version 1.2 adds `maxLength` for the question to the description as well — clarification 9a.)
2. The product listens on `127.0.0.1:5090`. The launch configuration is in the plan.
3. The nine endpoints are all that scenarios 1–5 and 7–9 need and that [spec F001](../frontend/F001-sky.ru.md) (Russian) listed (clarification 2): the sky goes only through this contract. If the sky needs more, this spec is changed, as a new version.

   **Generality measure** — how many articles link to the knowledge item (the number of `draft.candidate` rows pointing to it), as in the concept ([game design, the section on depth](../../concept/design-01-game-design.en.md)). **Ways in the fog** — the knowledge item's links from the draft that did not enter the first ways.

**Behaviour.**

4. Errors are `ProblemDetails` per the code standard (section 5), without extra fields: `type` is a stable error-kind code by which the client tells them apart; `detail` is human-readable text in Russian, which the sky shows as is (spec F001 asks for Russian text; the author's interface language is Russian, article 15).
5. The AI is waited for 180 seconds. No answer — 504, an answer in the wrong shape — 502; nothing in the database. A dry run calls the AI for real (it spends the subscription), except in `replay` mode.
6. The same question asked twice is two questions: a repeat is not merged.
7. The AI requests are written anew in `src/`, in English, the answer in Russian (article 15). The request version in `atlas.generation` is `product-1`: it shows which service recorded the answer. The AI answers recorded in `prototype/service/replay/` may be taken into the tests as data if they fit the new answer shape; the probe's code may not.
8. The transaction is opened only around the write: the call to the AI happens before it and outside it (§60). A dry run rolls back the same transaction.
9. A knowledge item "outside the registry" without an article is returned with an empty article and no ways until a card is written for it.
9a. **The question length limit is a service setting (the author's decision, §105).** The rest is the assistant's choice.
   - **Where and how it is set.** The setting `Atlas:Questions:MaxLength`. The default value is 1000, as in version 1.1; it is written in the code, and the repository's `appsettings.json` has no such line. The author changes the limit with the environment variable `Atlas__Questions__MaxLength` in the launch configuration, or with a line in `appsettings.json` on the author's PC, without committing it. The value is read at start; a new value takes effect after a restart. How it reaches the check and the OpenAPI description — in the plan.
   - **Bounds.** From 1 to 10 000; the upper bound is because the whole question goes into the request to the AI. A value outside the bounds — the service does not start; the error names `Atlas:Questions:MaxLength`.
   - **What is limited.** Only the author's question in `POST /api/questions`. The next questions are written by the AI, and the limit does not restrict their length.
   - **How it is counted.** The same way as the input box in a browser and `string.Length` in C#: emoji and rare signs count as two. The OpenAPI schema counts such signs as one, so for them the service is stricter than the schema; for ordinary text there is no difference. The text is counted as it arrived. The length is checked first, then emptiness: 2000 spaces with a limit of 1000 count as "too long". Cleaning the text after the check cuts nothing.
   - **Refusal.** A question that is too long — 400 `invalid-input`, `detail` — «Вопрос длиннее N знаков.», where N is the limit. The refusal comes from the FluentValidation check, not from an attribute, so the length refusal changes `title` and `detail` (before, it was the general «Неверный запрос.»).
   - **One value in two places (§105).** The FluentValidation check and `maxLength` of the `question` property in the OpenAPI description take the value from the setting. The `[StringLength]` attribute with a number in the code goes: an attribute does not read settings. The field description does not name the number: the limit is only in `maxLength`. The code standard (section 6) and ADR 0008 (addendum 1) are changed in the same commit as the code: a length set by a setting is checked by a validator, not by an attribute.
   - **The description in the repository.** `src/Atlas.Api/openapi/v1.json` is written at build time with the default value: the build does not read the setting (how — in the plan). The contract test compares the file with the description of a service started with the default value; the environment variable on the PC does not affect it.
   - **What the sky sees.** The real limit of the running service is visible in the description it serves (`GET /openapi/v1.json`, the Swagger page) and in the `detail` of the refusal. The sky has no separate address or field with the limit: a question that is too long gets 400 `invalid-input`, and the sky shows `detail` as is (clarification 4). The sky holds its own input-box limit (now 1000, spec F001). So a setting above 1000 is not visible in the game until F001 changes its number; a lower setting — the sky shows the service's refusal. If the sky needs the number itself — a new version of this spec.
   - **The contract** changes in one thing: `AskQuestionRequest.question` gets `maxLength`. There are no new addresses and no new response fields.

**Data.**

10. **The probe's copy** — the database `atlas_proto` in the container `atlas-pg-probe`: the schemas `atlas` and `draft`, the function `draft.first_ways` and the tables `draft.kind`, `draft.area*`; probe schemas are not copied. Disk C has enough space (120 GB free, the draft is about 10 GB). The probe service gets a new connection string in its settings; the only change to the probe's code is that.
11. The schema has no ban on a second visit row for one star. The product writes a visit with a single "insert if the row does not exist yet". After the probe moves, the second writer into the working layer disappears, and so does the race of two services for which this clarification was in version 0.2.
12. **The first migration** creates the `atlas` schema exactly as it is in the working database: tables, constraints, indexes, comments, the function `atlas.norm`, the view `atlas.name_lookup`. On a database where the schema already exists, the apply command first compares the schema with the migration. No differences — it writes a row to the migration history and executes nothing. Differences — it refuses and prints them.
13. **Constraint and index names** change per the database standard (section 2). After that the source of the `atlas` schema is the migrations; the probe 010 `schema.sql` remains history and describes the old names. The probe's copy keeps the old names: the probe does not rely on them (its `on conflict` names columns).
14. The migration history is the table `atlas.ef_migrations_history`. A migration sets `lock_timeout = 5s`; if it did not get the lock — retry.

**Tests.**

15. The test database is a separate database in the same container, the same kind of copy as `atlas_proto`, but its own. How it is made and returned to its original state is in the plan. A test whose connection string names `atlas_probe` does not run: that is the "working database" of criterion 3.

**Words.**

16. "Product service" — the service in `src/`; "probe service" — `prototype/service/`; "probe's copy" — the database `atlas_proto`. They are not added to the glossary: these are words of this spec, not of the subject domain.

## Open questions

**No questions for the author.** He decided the boundaries and size in §74.

**By approving the spec, the author agrees** to three changes to the `atlas` schema of the working database (the table in the "Behaviour" section, §35) and to the probe moving to the copy `atlas_proto`.

**Assistant's choices made while preparing the draft:**

- The working database keeps the name `atlas_probe` until the author decides on a reference database (§67): renaming a database is extra risk for the sake of a name.
- The order of the next specs: the new sky (the author is starting it in parallel, §74) → the card → the draft loader.

## Version history

| Version | Date | What changed | Status |
|---|---|---|---|
| 0.1 | 09.12.2026 | First draft | draft |
| 0.2 | 09.12.2026 | Clarity check: 14 clarifications — the assistant's choice; one question to the author — boundaries and size | draft |
| 0.3 | 09.12.2026 | Per §74: API only with its own contract, without the probe's page; the reconciliation rule is written in the spec; the probe moves to the database copy `atlas_proto`; the contract is aligned with what spec F001 asks for; 16 criteria instead of 19; no questions for the author | draft |
| 0.3.1 | 09.12.2026 | The spec moved to `docs/specs/backend/` and is called B001; the sky spec is F001 (§78). Behaviour did not change | draft |
| 1.0 | 09.12.2026 | Approved by the author: "spec approved. continuing". Together with it — agreement to three changes to the `atlas` schema of the working database and to the probe moving to the copy `atlas_proto` | approved |
| 1.1 | 09.12.2026 | Per §102: the API documentation goes through Swagger. Clarification 1 no longer forbids an interface: a Swagger UI page over the same OpenAPI description, descriptions, parameters, codes and examples from XML comments; new criterion 8a checks the descriptions and the page. The contract, responses and `.http` do not change; descriptions and examples are added to `v1.json` — the sky session regenerates `types.gen.ts` (`npm run api`) in its own commit. Approved by the author: "spec approved" (§103) | approved |
| 1.2 | 09.12.2026 | Per §105: the question length limit is the service setting `Atlas:Questions:MaxLength` (default 1000, from 1 to 10 000), not a number in the code; closes TD-16 for the question length. The FluentValidation check and `maxLength` in the OpenAPI description take the value from the setting; a question that is too long gets 400 `invalid-input` with the limit in `detail`. Clarification 9a, criterion 8b. Contract: `AskQuestionRequest.question` gets `maxLength`; `v1.json` in the repository shows the default value. The sky keeps its own input-box limit (F001); a setting above 1000 is not visible in the game until F001 changes it. Clarity check — the assistant; blind review by Fable (GPT over its daily cap), 10 findings applied. Approved by the author: "approve" (§106) | approved |
| 1.2 | 09.12.2026 | Accepted by the author: "looked at it already, approve" (§106) — the `/swagger` page (criterion 8a), criteria 9–11 with the `.http` file. Criterion 8b checked by tests after the 1.2 code (511fac3, 3aceee7; 156 tests); code review by Fable, not checked by GPT (cap) | accepted |
| 1.2 | 10.12.2026 | Changed by spec B002 1.0 (§113): addresses (https on the home address as well), Swagger and the API description only on this PC, a 403 `forbidden-origin` response on writing operations, the service serves the sky files and the root certificate, compression and `nosniff` on responses. B001 itself is not edited - see the section "Changes to B001" of spec B002 | accepted |
