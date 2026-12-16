# Atlas of Knowledge — where we are and where we are going

- **Updated:** 16 December 2026
- **Status:** the order of stages is proposed by the assistant, awaiting the author's approval
- **Russian:** [`roadmap.ru.md`](roadmap.ru.md). The author reads and approves the Russian version; this one mirrors it.

This document answers three questions: which stage we are at, what we are doing now, what comes next. The list of all features and ideas is in [`backlog.ru.md`](backlog.ru.md). What this product is: [`concept/concept-v0.4.ru.md`](concept/concept-v0.4.ru.md) (a draft in Russian, awaits the author's approval).

## The next checkpoint — "The atlas in hand" (the author's decision, §157)

The author, at home with his iPhone on the home Wi-Fi, asks a question, flies the route and opens a card the AI wrote and checked itself. Then the author's daily trial decides what version 1 still needs.

| Piece | Specs | State on 16 December |
|---|---|---|
| The sky on the phone | F001 1.4.2 | **accepted** on the iPhone (§177, `v0.1.3`): the answer's fog and the constellation out of it, stars D, the finger gestures of §175 |
| The phone over the home address | B002 1.1, stage 2 | code ready; the iPhone check on the test service; the working one after the decision on the PC's address (§157) |
| The card with the AI's check | B003, F002 | F002 1.1 **accepted** on the iPhone (§177, `v0.1.3`); the author sees the AI's check of a card on the working service — B002 T35а, QA's re-run of 5a–c and 8b/8d is on a writing copy (5093, `atlas_try`) |

Already behind: B001 accepted (1.4 is `v0.1.2`, 16 December: a dry run only on a database copy), F001 1.1, 1.3 and 1.4.2 and F002 1.1 accepted (`v0.1.3`, 16 December, §177).

## Where we are now

**Stage 4 of 6 — the application skeleton: the product code is written by specs.** Spec B001 for the backend — the data model, migrations of the `atlas` schema and the skeleton of the service with its API (question, knowledge item, sky, flight) — was accepted by the author on 9 December (§106), version 1.2, tag `v0.1.0`; the code is in `src/` (four assemblies, ADR 0008), the API documentation page is `/swagger`. The product's sky is run by the frontend session under spec F001 (approved). The service of probe 017 stays a playground for ideas (§74); the product is written from scratch. Stage 2 (the data foundation) and stage 3 (the data model) are in essence closed by spec B001: what of the probe's schema the author approved, and what is a hypothesis — in it and in [`concept/model-02-table-schema.en.md`](concept/model-02-table-schema.en.md). Probe 024 — the map of meaning ([analysis](analysis/meaning-models-where-they-help.en.md), [probe](probes/024-map-of-meaning.en.md)) — was done on 9 December and awaits the author's look: neighbours by meaning do not replace the AI's choice, while the map of meaning lays out knowledge by areas on its own.

## Stages

| № | Stage | What we get | State |
|---|---|---|---|
| 1 | Concept and PoC | It is clear what we are building; a probe page that is convenient to use | **done** 30 November |
| 2 | Data foundation | Decided: what counts as a knowledge item, which planes there are, where the base comes from | mostly done: the frame — Wikipedia dumps, the kind and areas — from Wikidata (probes 004–020) |
| 3 | Data model | The database schema: knowledge items, synonyms, kind and areas, three layers of links, statuses | the basis was decided on 7 December; in the table schema the author approved the knowledge id and the question as a separate record (§31, §38), the rest is hypothesis: [`concept/model-02-table-schema.en.md`](concept/model-02-table-schema.en.md) |
| 4 | Application skeleton | A local application: question → route → knowledge → transition, everything is stored | **in progress**: the service — spec B001 accepted on 9 December (`v0.1.0`), version 1.4 on 16 December (`v0.1.2`); the sky — spec F001 |
| 5 | Verification and accuracy | A second AI pass, statuses, reconciliation with Wikidata | not started |
| 6 | The sky in the product | The design accepted by the author (probe 015, §47) moved into the application, works from a phone | not started |

After stage 6 comes version 1: the author uses the application every day instead of the chat.

## Stage 2 — what is left

On 7 December two analyses were made at the author's request. The author has not read them yet; everything in them is a hypothesis.

- [`reports/world-shape-and-atlas-algorithms.ru.md`](../reports/world-shape-and-atlas-algorithms.ru.md) — whether the idea is feasible, what a "plane" is, whether the sphere is right, cycles, the route.
- [`reports/atlas-knowledge-base-sources.ru.md`](../reports/atlas-knowledge-base-sources.ru.md) — where to get the base and how to process it.

Notes with sources are in `research_notes/`.

What was decided on 7 December (details: `concept/discussion-02-claude.ru.md`, §22):

- We do not use the word "plane". A knowledge item has one **kind** and any number of **areas**. The author left the choice to the assistant and may reverse it.
- Connectedness is inside the sphere, what is common is at the centre. The surface is a smooth transition to neighbouring topics.

Probe 005 is done ([`probes/005-knowledge-kind-from-wikidata.en.md`](probes/005-knowledge-kind-from-wikidata.en.md)): the kind can be taken from Wikidata; people and places are two thirds of the base, concepts about 5%; concepts are separated worst of all; queries to the service for a full load are too slow.

Probe 006 is done ([`probes/006-parsing-wikipedia-texts.en.md`](probes/006-parsing-wikipedia-texts.en.md)): the texts of the Russian Wikipedia are parsed in 11.5 minutes; there are three times fewer links from the text than raw links, and 95.5% of reader transitions go through them; hub articles such as "России" (Russia) remain.

The author's decision of the evening of 7 December (`concept/discussion-02-claude.ru.md`, §25): ideal accuracy is not a goal; the product keeps a note that the content was created by the AI and checked by it. The consequence, the assistant's hypothesis: stage 2 does not wait for accuracy measurements on large samples.

The author's idea (§26): at every generation of a description, the database is reconciled with the generated text.

Probe 007 is done ([`probes/007-links-and-reconciliation.en.md`](probes/007-links-and-reconciliation.en.md)), ten knowledge items: the mixed method is good enough to be the main one; reconciliation with the database works without the AI; from memory the AI almost never invents knowledge items (67 names out of 70 are in the registry) and adds meaningful links that Wikipedia does not have; it does not choose hub articles.

Decisions of the author that are needed to move on:

1. **How to fill the base.** Two ways, the comparison is in [`data.en.md`](data.en.md): as we go (download nothing, take the kind and the neighbours by query when entering a knowledge item) or everything onto the disk at once (about 50 GB). The author leans towards the second ("может разом выгрузить к себе на диск" (could dump it all to the disk at once)), no decision yet.
2. **Permission to download.** The texts of the Russian Wikipedia and the reader transitions were downloaded on 7 December to the second PC, into `data\ruwiki\`. The beginning of the Wikidata dump was checked: Russian titles and descriptions are in it. What remains to decide: the whole Wikidata (43.8 GB) and the `page_props` table for the second PC (59 MB) — without it the articles have no Wikidata identifiers. The other six tables are not needed on the second PC (probe 006).

The question "who builds the links" was closed on 7 December (§27): the **mixed method** — links in the article text give candidates, the AI chooses and may add its own; **after every generation the text is reconciled with the database**. The details (how many own links, the outcomes of reconciliation) are hypotheses.

The data model, the author's decisions of 7 December (§28): **two layers** — the draft from the dumps is reloaded, the author's layer only grows; **link candidates are in the database in full**; a knowledge item **"outside the registry" is created** with the note "no Wikipedia article". The composition of records and the fields in the proposal are hypotheses.

Probe 008 is done ([`probes/008-loading-draft-into-postgresql.en.md`](probes/008-loading-draft-into-postgresql.en.md)): the draft loads into PostgreSQL in 67 seconds and takes 5.8 GB; the neighbours of a knowledge item are found in 1–2 ms, a title in fractions of a millisecond. There are 45.4 M candidates from knowledge to knowledge (the proposal assumed 54 M). PostgreSQL 18.7 runs in Docker, which the author installed on the second PC (§29).

Probe 009 is done ([`probes/009-route-for-a-question.en.md`](probes/009-route-for-a-question.en.md)), six questions: a route from the AI's memory and a route from the neighbourhood found by the database are equally connected (two thirds of adjacent steps are joined by a link). From memory, 4 steps out of 36 were not found in the database; from the neighbourhood, all are in place, but the database narrows the answer. The assistant's proposal: a route from memory, then reconciliation. The author read three questions out of six blind and approved this method (§36, §37).

The table schema is written ([`concept/model-02-table-schema.en.md`](concept/model-02-table-schema.en.md)) and created in the database; probe 010 ([`probes/010-schema-in-database.en.md`](probes/010-schema-in-database.en.md)): the data of probes 007 and 009 went into it without loss, a reload of the draft (about two minutes) does not change the knowledge ids and does not touch the author's layer. The author looks at the schema in pgAdmin: `http://127.0.0.1:5050`.

The author's decisions of 8 December (§31): **a knowledge id is issued once**, a reload recognises a knowledge item by the number of its Wikipedia article; **everything in English**, except the author's communication with the assistant — the database, comments, code; **documents have two versions**, English and Russian. A question is a separate record, not a knowledge item (§38).

The author's decision of 8 December (§32): in the author's version **the content of the atlas is in Russian only**. At the author's request an analysis "language and database for the future" was made ([`concept/analysis-02-language-and-database.en.md`](concept/analysis-02-language-and-database.en.md)): the assistant's proposal — .NET and PostgreSQL stay, a second database is not needed; PostgreSQL finds a path between two knowledge items in 10–120 ms. The author has not read the analysis.

Probe 011 is done ([`probes/011-finding-knowledge-under-another-name.en.md`](probes/011-finding-knowledge-under-another-name.en.md)), 3000 hidden synonyms and 23 names from the AI: word search finds a knowledge item under another name in 80% of cases, a model in 74–79%, together 90%; the large model is no better than the small one; the ready-made index for vectors with default settings loses a third of the answers. The assistant's proposal: version 1 reconciles names without a model, the database finds candidates, the AI decides.

The author's decision of 8 December (§39): **the author must not be asked constantly.** The assistant's reading: name reconciliation goes on without the author, and there are no mandatory "awaiting review" queues in the product.

The author's questions of 8 December (§40): was the data processed well, and what is the cause of the weak numbers of probe 011. Probe 012 is done ([`probes/012-names-dropped-by-parsing.en.md`](probes/012-names-dropped-by-parsing.en.md)): the cause is mostly the composition of the test set (365 of the 594 misses of word search are names not in Cyrillic, 57 more are not synonyms); on names of the same knowledge item words find 93%. The parsing dropped link texts, bold names and the mark "redirect to a section"; this moves the search numbers by 2–3 points, but link text is exact (the needed knowledge item comes first in 94.5% of cases, 14 of 17 real names from the AI) and knows the usual meaning of an ambiguous name. The conclusions are hypotheses.

The author's request of 8 December (§42): to click through the graph. Probe 014 is closed ([`probes/014-walking-the-graph.ru.md`](probes/014-walking-the-graph.ru.md), Russian): a page over the real database — search for a knowledge item, its text, its links as a list and as a map. The author's verdict (§43): the page is fine and the links are found well; the firewall settings for the phone stay unchanged.

The author's request of 8 December (§43): design concepts — the assistant analyses how a person finds their way in the atlas and draws concepts. "I need a beautiful, convenient game"; "I am building a 3D game, I need game design" (§44). This work runs in parallel with stage 2.

Done: a game design proposal ([`concept/design-01-game-design.en.md`](concept/design-01-game-design.en.md)) and probe 015 — a playable concept on real data ([`probes/015-game-concept.en.md`](probes/015-game-concept.en.md), https://claude.ai/artifact/1XqbS2E1BbyPH9n9nzva1Z, private): a sky of six expeditions, entering a star, ways on along the links.

The author looked at version 1 (§45): the style is "Cosmos"; the card is a modal window on a double or a long press; going back is needed; there is too much choice — links are to be shown gradually, with the modes "explorer" and "atlas"; the graphics are not good enough; game mechanics are not coming back for now. Version 2 of the concept follows these remarks. The author gave two remarks on it (§46): the names of links only on hover, except for the current star; a cursor of its own is needed. Version 3 is made and published at the same link.

**The author accepted the design for version 1** (§47): "UI/UX is all fine for now", the graphics have "certainly room to grow". Probe 015 is closed. The probes of the look are over; the design moves into the application at stage 6.

Next, in order:

- **the name reconciliation rule** from probe 011 with the addition from probe 012 (candidates by link text) — adopted: the author entrusted the choice to the assistant (§41) and can cancel it;
- **downloading Wikidata and `page_props` is allowed** (§41): the `page_props` table is downloaded and verified; the Wikidata dump (43.8 GB) is downloaded, parsed in 53 minutes and loaded into the database — probe 013 ([`probes/013-wikidata-for-the-whole-base.en.md`](probes/013-wikidata-for-the-whole-base.en.md)). The kind of a knowledge is obtained for the whole base; concepts are in the remainder of 8.9% (164 thousand articles); Wikidata adds few names; its links are a passport, not a way on. The author approved four conclusions (§49): Wikidata from the file, the kind of a knowledge from its classes, the rule for concepts from the remainder, the aliases into the registry of names;
- the parsing for the draft collects link texts, bold names and the mark "name of a part" — a hypothesis of probe 012, to be done at the next reload;
- translation into English of the documents valuable to investors and employers (§38): done — the face of the repository, the plan, the data, the model proposals, the analyses, probes 001, 004–013 and 015;
- the way to build a route is **decided** (§37): the AI writes it itself, then reconciliation with the database. The author read the routes blind (§36): both ways give good, connected routes;
- spec B001 — the data model; product code starts with it;
- **the rule for concepts** — probe 016 is done ([`probes/016-rule-for-concepts.en.md`](probes/016-rule-for-concepts.en.md)): the AI labels the 2,127 most frequent Wikidata classes once, and an article takes the kind of its nearest labelled class. There are 93.6 thousand concepts (5.1% of the base), 97.7% of the articles get a kind. The rule is **adopted**: the author entrusted the choice to the assistant (§51) and can cancel it. Nature ("Water", "Cat") is kept apart from concepts; the tenth kind is "fictional";
- probe 004 is **closed**: the way of filling took shape from the author's decisions — Wikipedia dumps as the skeleton, links the mixed way (§27), Wikidata from the file (§49), the kind of a knowledge from labelled classes (§51);
- **the service in PoC mode** (§50, [probe 017](probes/017-service-skeleton.en.md)): .NET and PostgreSQL, question → route → card → trail, the sky of probe 015 on live data. Real generation works: a question with a route takes 7–8 s, a card 7 s. The sky opens on the author's phone (§54). A tester agent checked the service (§55): nine defects are fixed; three more were fixed later on the author's word (§58, §60), four findings are left open. An answer of the AI is finished even when the connection drops, and "Back" is written to the trail (§60). Reconciliation accepts a match that rests only on a Wikidata alias when a neighbour links to that knowledge (§58);
- the kind of a knowledge is in the draft: table `draft.kind`, 1.8 million rows; the service of probe 017 does not read it yet;
- **which three ways first** — probe 018 ([`probes/018-first-three-ways.en.md`](probes/018-first-three-ways.en.md)): before the card the ways go by weight — reader transitions, a link back, the first paragraph and a correction for the kind of a knowledge. 57% of the first three are those the AI would choose (the service now: 51%). The rule is chosen by the assistant (§41) and is in the database as the function `draft.first_ways`; the service of probe 017 calls it (a running instance — after a restart);
- **Wikidata aliases in the registry of names** — probe 019 ([`probes/019-wikidata-aliases-in-the-registry.en.md`](probes/019-wikidata-aliases-in-the-registry.en.md)): the author's decision (§49) is carried out, 195 thousand names with a source mark are added to the draft; 61 thousand names that coincide with a disambiguation page are held back. The selection rule is the assistant's choice (§41), the author can cancel it;
- **areas of knowledge** — probe 020 ([`probes/020-areas-of-knowledge.en.md`](probes/020-areas-of-knowledge.en.md)): **the author approved the system (§57)** — three axes (theme, place, time), the theme in two levels: 18 large areas and area nodes without a limit on their number (the base already has 6.5 thousand). The large area is assigned automatically and is right for 92–93% of the articles of the sample, for 81–82% of the concepts; the whole base takes a minute and a half. The areas are in the draft (`draft.area`, `draft.area_node`, `draft.area_tie`), the service does not read them yet; place and time are not in the draft;
- concept 0.4: the draft is written and extended with the design decisions and probe 013 ([`concept/concept-v0.4.ru.md`](concept/concept-v0.4.ru.md), Russian), awaits the author's approval; the English version follows the approval.

Everything about data is collected in [`data.en.md`](data.en.md).

Not yet checked: a reload with a real second dump; how the schema will fit into .NET code; the share of the subscription limit per card; a route for a question at the junction of distant areas; choosing among variants when a name is ambiguous; the accuracy of the kind of a knowledge from Wikidata; areas; the AI as a judge "the same knowledge, a close one or a new one"; tuning the index for vectors.

## Preparing for the first spec

The author's words on 8 December (§63): "it is time to prepare for the first spec"; connect OMC and the skills for development; create folders for ADRs, analysis, database standards and code standards; the stack of the service is .NET 11, Feature Slice, MediatR, EF Core, CQRS, Minimal API, `IDistributedCache`.

Done:

- **Architecture decisions** — [`adr/`](adr/README.md): the stack named by the author is recorded in ADRs 0001–0004 as accepted; what the assistant added is kept apart in each of them and remains a hypothesis.
- **Standards** — [`code-design/backend.en.md`](code-design/backend.en.md), [`code-design/frontend.en.md`](code-design/frontend.en.md), [`db-design/standards.en.md`](db-design/standards.en.md). The assistant's proposals; the author has not read them.
- **Analysis** — [`analysis/`](analysis/README.md): a glossary and the use cases of version 1.
- **Project skills** for the backend, the database, the client, architecture and devops; the reviewing agent now also checks code against the standards.
- **Plugins are installed for the project:** OMC 5.8.10 and the Microsoft `dotnet/skills` set (C#, EF Core, ASP.NET Core, .NET 11). The author installed Node.js on their own. The testing plugin is disabled until tests exist. OMC has not been tried in real work: it starts in a new session after the application is restarted.
- **Addition 1.1 to the process** ([`process/sdd.ru.md`](process/sdd.ru.md), Russian): the place of ADRs, standards and OMC in spec-driven work. Awaits the author's approval.
- **The constitution** ([`constitution.en.md`](constitution.en.md)) — at the author's word (§66): principles that specs, ADRs and code follow. The articles hold only the author's decisions, each with its paragraph of the log; only the author can change them. Version 0.2: the author has not read the selection or the wording. The assistant maintains it.
- **Five decisions of the author on 8 December (§67):** tests run on a copy of the reference database; the work goes by spec, plan and tasks; before approval a spec passes a check for ambiguities (the clarify-check); the client stack is approved with high-quality 3D graphics in view; MediatR is 12.5.0, the last free one ([ADR 0005](adr/0005-mediator-library-license.en.md) is accepted). The order of work is addition 1.2 to the process; the templates of the plan and the tasks are in [`specs/`](specs/README.md) (Russian).

Awaiting the author:

Holding the work:

1. **Spec B001** — approved (§80); implemented on 9 December by its plan and tasks: the service skeleton, database copies, the EF Core model and migrations with the working database adopted under them (T01–T15); the AI through `claude -p` and recorded answers, the reconciliation rule, the nine addresses (question, next question, list, question by number, knowledge, sky, trail, flight, back), dry runs, the OpenAPI description and the `.http` file, launch configurations `product` (5090), `product-test` (5091), `product-test-ai` (5092); 72 tests on the copy `atlas_test` (T16–T25). Left: the `spec-reviewer` check and the author's acceptance with the `.http` file. The draft was written on the author's word (§71): [`specs/backend/B001-data-model-and-service-skeleton.ru.md`](specs/backend/B001-data-model-and-service-skeleton.ru.md) (Russian). Version 0.3 by §74: the service is written from scratch, without the probe's code; the skeleton in `src/`, the author's layer under migrations, the use case "question → route → knowledge → flight" through its own API (checked with an `.http` file and the OpenAPI description), tests on a copy of the database; the probe moves to the copy `atlas_proto`, the author's working layer belongs only to the product. The contract matches what spec F001 (the sky) asks for. No questions for the author; it waits for approval. **Spec F001 — the sky of the product** ([`specs/frontend/F001-sky.ru.md`](specs/frontend/F001-sky.ru.md), Russian, version 0.4, a parallel session): the client on the ADR 0006 stack does everything the author uses in the sky of probe 017, the picture is the full and simple tiers of probe 021, the phone is included; it is written alongside the service and accepted after spec B001. Writing a card is a separate spec (§75). No questions for the author; it waits for approval.
2. **What in the sky has to be a 3D model** (§67): celestial bodies — stars, planets, nebulae; or objects by kind of knowledge and area; or something else. The client stack and the amount of work depend on the answer.

One word, whenever convenient:

3. **The plan before the code:** whether implementation waits for the author's word on the plan. By default it waits.
4. **The constitution** ([`constitution.en.md`](constitution.en.md)): one page; on the author's word it becomes version 1.0.
5. **OMC:** whether to run `omc-setup` in project mode; whether multi-agent modes may be run inside an approved spec without a separate word (the subscription is shared with the author's job).
6. **Does the database of version 1 stay in a Docker container on this PC?** The author has not decided this; where the copy for tests lives depends on the answer.
7. **Concept 0.4:** approve it or treat it as history — its decisions are now collected in the constitution.

Later:

8. **A probe of the picture's maximum** ([`probes/022-maximum-of-the-picture.en.md`](probes/022-maximum-of-the-picture.en.md)) — the author's words (§69): "I'd like to test the maximum of what we are capable of"; started on "Yes, start" (§70), done on 9 December; **closed (§72–73):** the author barely saw a difference, "let's move on already". The client stack ([ADR 0006](adr/0006-frontend-stack.en.md)) is accepted for the platform: "the quality itself reaches the bar" (the assistant's reading).
9. **Which database is the reference one** — when version 1 is released (the author's decision, §67).
10. **The standards, the constitution, ADRs 0001–0006, additions 1.1 and 1.2 to the process** — the author will read them again (§74); the assistant's proposals in them are not approved yet.

## Web or engine

The author's words on 8 December (§64): the assistant chooses the client stack itself; the author is thinking of a desktop application on an engine for the sake of graphics; the current picture "does not come close at all" for the product; an analysis is needed.

- The analysis — [`analysis/web-3d-or-desktop-engine.en.md`](analysis/web-3d-or-desktop-engine.en.md). The assistant's proposal: the picture is held back by the prototype (a library of 2021 and a single technique), not by the web; an engine costs the phone, the convenience of text and the speed of work.
- The stack — [ADR 0006](adr/0006-frontend-stack.en.md): the client stays on the web; TypeScript, three.js through WebGPU, Vite. **Accepted for the platform and the rendering stack (§69):** the author on probe 021 — "the quality itself reaches the bar"; that this is a decision about the platform is the assistant's reading. No 3D model is required; the player's ship is the author's idea.
- **Probe 021 — the ceiling of the picture on the web** ([`probes/021-web-graphics-ceiling.en.md`](probes/021-web-graphics-ceiling.en.md)): done on 9 December. One scene on three.js 0.187 through WebGPU: a volumetric nebula, 400 thousand stars on the GPU, a shader star with a corona, a loaded compass with materials, bloom, depth of field. A frame on an RTX 3080 costs 4.8 ms in 1080p and 8.7 ms in 4K; the simple tier on WebGL 2 works. The web did not give ray tracing or global illumination. Open on the PC (`http://localhost:5084/`) and for the phone (`http://192.168.0.3:5084/`). **Closed (§68–69):** "the quality itself reaches the bar", "the model's quality is good"; at the author's request the nebula flows and billows (a frame costs 6.7 ms in 1080p), the flying dust is removed. Next — a probe of the picture's maximum.
- **Probe 022 — the maximum of the picture on the web** ([`probes/022-maximum-of-the-picture.en.md`](probes/022-maximum-of-the-picture.en.md)): done on 9 December. The "Maximum" tier (`?tier=max`): the star's light through the dust with the cloud shadowing itself and forward scattering, the nebula lights the model, shadows, temporal anti-aliasing, lens effects, a denser volume and more stars. A frame costs 10.2 ms in 1080p (the full tier 6.3) and 33.9 ms in 4K (the full tier 21). Beams in haze did not work out — switched off. The main lever next is the nebula at half resolution. **Closed (§72–73):** the author barely saw a difference; moving on — spec B001.

This question does not hold spec B001: that spec is about the data model and the skeleton of the service.

## How we work

- The author reads documents and approves ideas. Proposals and implementation are the assistant's.
- From 9 December we work by specs: spec → clarify-check → approval by the author → plan → tasks → code → review → acceptance ([`process/sdd.ru.md`](process/sdd.ru.md)). Backend and frontend specs are separate (§78); two sessions run them. Probes remain for the visuals, the game loop and measurements.
- Every proposal is a short document. The author's decisions are recorded in `concept/discussion-02-claude.ru.md` and here.

## What the author has postponed

- The rule for placing stars in the sky.
- Game mechanics, rarity, collections, signatures.
- A plan for spending the subscription limit.
- Filtering, tracking of relevance, scientific evidence.

## History

| Date | What happened |
|---|---|
| 29.11.2026 | First prototype, the concept accepted. The frame of version 1 and the stack decided. Probes 001 and 002 |
| 30.11.2026 | Probe 003: PoC proven. Concept 0.3. Three layers of links and the identity of knowledge items accepted |
| 01.12.2026 | Probe 004: Wikipedia dumps give 1.8 M knowledge items, but the composition and links need selection |
| 07.12.2026 | Work moved to a new session. Roles distributed. The decision on planes. This document and the backlog created. Two analyses: feasibility and sources of the base |
| 07.12.2026, evening | Work moved to the second PC. The texts of the Russian Wikipedia and the reader transitions downloaded; the beginning of the Wikidata dump checked |
| 07.12.2026, evening | Probe 006: parsing of the Wikipedia texts in 11.5 minutes; links from the text reconciled with reader transitions |
| 07.12.2026, evening | The author's decision on the accuracy bar: ideal accuracy is not a goal, the note "created and checked by the AI" stays |
| 07.12.2026, evening | The author's idea: generation reconciles the database. Probe 007: links by the mixed method and reconciliation with the database on ten knowledge items |
| 07.12.2026, evening | The author approved the mixed method of links and reconciliation after generation. The data model proposal written |
| 07.12.2026, evening | The author answered "yes" to three questions on the data model: two layers, candidates in the database in full, a knowledge item "outside the registry" is created |
| 07.12.2026, evening | The author installed Docker. Probe 008: the draft in PostgreSQL — 67 seconds, 5.8 GB, neighbours in milliseconds |
| 07.12.2026, evening | Probe 009: a route for a question in two ways on six questions |
| 08.12.2026 | Proposal 02: the table schema. Probe 010: the schema in the database, a reload does not break the author's layer. pgAdmin deployed |
| 08.12.2026 | The author approved the knowledge id rule and English for everything except communication; documents have two versions |
| 08.12.2026 | The content of the atlas in the author's version is in Russian only. Analysis 02: language and database for the future, with a measurement of graph traversals |
| 08.12.2026 | Documents renamed by the author's decision: one English name, the locale appended (`name.ru.md`, `name.en.md`) |
| 08.12.2026 | The author read the routes of probe 009 and decided: the AI writes the route itself, then reconciliation with the database |
| 08.12.2026 | The author's decision: data in the database must not be lost. A backup of the author's layer on another disk, checked by restoring; the schema script does not wipe the database without confirmation |
| 08.12.2026 | The author's decisions: a question is a separate record; translate the documents valuable to an outside reader. README rewritten, English versions of the proposals, analyses and probes made |
| 08.12.2026 | Probe 011: a knowledge item under another name is found by words no worse than by a model. The author's decision: the author must not be asked constantly |
| 08.12.2026 | Probe 014 on the author's request: a page to walk the graph from the real database |
| 08.12.2026 | Probe 014 closed: the page suits the author. The author's words: the atlas is a 3D game and needs game design. A game design proposal and probe 015 — a playable concept |
| 08.12.2026 | The author's remarks on the concept (§45): the "Cosmos" style, the card as a window, going back, less choice. Version 2 of the concept |
| 08.12.2026 | The author's remarks on version 2 (§46): the names of links only on hover, a cursor of its own. Version 3 of the concept |
| 08.12.2026 | Probe 013: Wikidata parsed and loaded for the whole base — the kind of a knowledge, names, links |
| 08.12.2026 | The author approved four conclusions of probe 013 (§49). Probe 016: the rule for concepts — the kind of a knowledge from labelled Wikidata classes, 93.6 thousand concepts |
| 08.12.2026 | "Decide yourself" (§51): the rule for concepts is adopted by the assistant on the author's behalf; nature is kept apart from concepts |
| 08.12.2026 | The kind of a knowledge is moved into the draft (`draft.kind`). Probe 004 closed |
| 08.12.2026 | Probe 018: which three ways to show first. The order of the service matches the choice of the AI in 51% of the first three, with the kind of a knowledge in 57%; the rule is in the database as the function `draft.first_ways` |
| 08.12.2026 | Probe 019: Wikidata aliases in the registry of names — 195 thousand new names in the draft, the name lookup did not slow down |
| 08.12.2026 | Probe 020: areas of knowledge — a system of three axes and two levels of the theme is proposed; the large area by the sum of the votes of Wikidata, the categories and the links is right for 92% of the articles of the sample |
| 08.12.2026 | The author approved the system of areas of knowledge: three axes (theme, place, time), the theme in two levels (§57). The list of 18 large areas and the rules of assignment are hypotheses |
| 08.12.2026 | The areas are put into the draft: a large area for 1.85 million articles, 6,491 area nodes, 1.3 million ties of knowledge items with them; 254 MB, 35 seconds |
| 08.12.2026 | The sky of the service of probe 017 is built as an artifact page at the author's request: a snapshot of 3,201 knowledge items around the asked questions, with no writing and no AI (`prototype/tools/sky_artifact/build.py`) |
| 08.12.2026 | The author's words (§59): "we do the areas", and a way to move across the sky is needed. The service of probe 017 reads the areas from the draft, the sky shows them at a star, in the card, at a constellation and at a way; one can walk across the sky — two fingers, Shift with the mouse, keys, a return button. The artifact page is rebuilt. How it looks is a hypothesis, the author has not looked |
| 08.12.2026 | The author tried the moving (§61): with the Shift key it is "inconvenient", one should move with the mouse buttons. The right button with a movement shifts the sky up, down, left, right |
| 08.12.2026 | The author on the service of probe 017 (§62): "the PoC seems to have proven itself. I like it" |
| 08.12.2026 | The author: "it is time to prepare for the first spec" (§63). The stack of the service is named; ADRs, database and code standards, a glossary, use cases and project skills are created. The question of the MediatR license is open |
| 08.12.2026 | The author: the client stack is the assistant's choice; a thought about a desktop application on an engine (§64). The analysis "web or engine"; the choice is the web, three.js through WebGPU; a graphics probe is proposed |
| 08.12.2026 | The author: "create and maintain a constitution as well" (§66). The constitution is created, version 0.1: articles from the author's decisions; the check against it is in the spec template, the skills and the reviewing agent |
| 08.12.2026 | Five decisions of the author (§67): tests on a copy of the reference database; work by spec, plan and tasks; the clarify-check; the client stack is approved with high-quality 3D in view; MediatR 12.5.0. Constitution 0.2, ADR 0005 accepted, addition 1.2 to the process |
| 08.12.2026 | The author accepted the design of the concept for version 1 (§47). Probe 015 closed |
| 08.12.2026 | The author allowed downloading Wikidata and `page_props` and entrusted the choice of the reconciliation rule to the assistant — the rule is adopted. A draft of concept 0.4 is written |
| 08.12.2026 | Probe 012 on the author's question about data quality: the weak numbers of probe 011 come from the composition of the test set; the parsing dropped link texts and bold names, they are exact but add little to the search |
| 08.12.2026 | The author's words: the service can be written, in PoC mode. Probe 017: a .NET service over the database and the accepted sky on live data |
| 09.12.2026 | Probe 021: the ceiling of the picture on the web — a nebula, stars on the GPU, a star, a model with materials; a frame costs 4.8 ms in 1080p on an RTX 3080. Waiting for the author's eye |
| 09.12.2026 | The author on probe 021 (§68–69): "the quality itself reaches the bar", "the model's quality is good"; the nebula is animated in a new way, the dust is removed. ADR 0006 accepted for the platform, constitution 0.2.1. The player's ship is the author's idea; the next probe is the picture's maximum |
| 09.12.2026 | The author: "Write the spec" (§71). The draft of spec 001 — the data model and the service skeleton — is written; it waits for the clarify-check and the approval |
| 09.12.2026 | Probe 022: the maximum of the picture on the web — light through the dust, the nebula lights the model, shadows, TRAA, lens; a frame costs 10.2 ms in 1080p and 33.9 ms in 4K on an RTX 3080. Waiting for the author's look |
| 09.12.2026 | The author on probe 022 (§72–73): barely saw a difference, "let's move on already". The probe is closed, work on the picture stops; next — spec 001 |
| 09.12.2026 | The author (§74): "let's write the service from scratch. our prototype is not fit"; the prototype develops for ideas. Spec 001 is rewritten as version 0.3: API only, the probe on its own copy of the database, the question stays in the spec. Article 27 of the constitution. The new sky is spec 002, in a parallel session |
| 09.12.2026 | The author (§78): frontend and backend specs are separate — their own folders, registries and numbers; a spec describes one side. Spec 001 became B001, 002 became F001; the card is B002 and F002 |
| 09.12.2026 | The author approved spec B001 (versions 1.0–1.2) and accepted it (§80, §103, §105, §106): the data model, migrations, the skeleton of the service with the API and the Swagger page; tag `v0.1.0`. The product code is in `src/`, written from scratch under ADR 0008 |
| 09.12.2026 | Probe 024, the map of meaning (§106–107): unlinked neighbours by meaning are a good step in 14% against 75% for the AI's choice; a map of 100 thousand knowledge items keeps the areas (81% of neighbours share the area) but not exact neighbourhood. Awaits the author's look |
