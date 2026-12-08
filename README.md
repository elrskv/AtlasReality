# Atlas of Knowledge

A personal tool for exploring the world and human knowledge. You ask a question and get a short route of connected pieces of knowledge; you step into any of them, read a short explanation, and move on to its neighbours. The next interesting topics are already prepared, so there is no need to type one chat request after another.

Russian version: [`README.ru.md`](README.ru.md).

**Status (8 December 2026): design and measurements, stage 2 of 6. There is no product code yet; since 8 December a proof-of-concept service runs the loop on the real database (probe 017); the author on it: "the PoC seems to have proven itself. I like it".** The repository holds decisions, proposals and probes — small experiments with one-off code and recorded results. The plan is in [`docs/roadmap.en.md`](docs/roadmap.en.md).

![A playable concept of the game on a phone screen: the sky, a star with three ways on, the card of a knowledge](docs/probes/img/015-version-2.png)

*A playable concept on real data from the database (probe 015, version 2): a question becomes a constellation; at a star the player sees three ways on and opens the card when they want to read.*

## The idea

- **The pain.** Curiosity in a chat means writing request after request, and the result is monotonous text. The atlas prepares the next topics in advance and shows where one is in the space of knowledge.
- **Not an educational product.** The goal is the pleasure of satisfying curiosity, not learning outcomes.
- **The unit is a Knowledge:** anything that can be named — a term, a phenomenon, a theory, a person, a place, a work.
- **The database stores structure, not articles:** knowledge, names and synonyms, typed links, claims with an epistemic status. The text of a card is written by an AI when the knowledge is entered.
- **Wikipedia gives the raw material, the AI builds the graph.** Links in the text of a Wikipedia article are candidates; the AI selects among them and may add its own. After every generation the text is reconciled with the database, without the AI.
- **Honest about its origin.** Everything is marked as created and rechecked by an AI; perfect accuracy is not the goal of version 1.
- **Version 1 is for one person** — the author — as a local application reachable from a phone over the home network.

## What has been measured

Every line is a probe with code in `prototype/` and a written result. Probes 006–012 work on the Russian Wikipedia dump of 1 December 2026.

| Probe | Question | Result |
|---|---|---|
| [001](docs/probes/001-generation-via-cli.en.md) | Can cards be generated through the Claude Code command line on an existing subscription? | Yes; a card with a verification pass takes about 22 s on Sonnet |
| 003 | Is the walk pleasant to use? | Proof of concept accepted by the author: a question, an answer as a constellation of several knowledge items in a 3D sky, a card with links on orbits; works on a phone. [`prototype/visual-probe-question-3d.html`](prototype/visual-probe-question-3d.html) |
| [005](docs/probes/005-knowledge-kind-from-wikidata.en.md) | Can the kind of a knowledge be taken from Wikidata? | Yes, but concepts are about 5% of the base and are separated worst |
| [006](docs/probes/006-parsing-wikipedia-texts.en.md) | How long does parsing the Wikipedia texts take, and are links from the text cleaner than raw ones? | 11.5 minutes for 2.1 M articles; three times fewer links, and they carry 95.5% of reader transitions |
| [007](docs/probes/007-links-and-reconciliation.en.md) | Who builds the links? | A mixed method: candidates from the article text, the AI selects and adds its own; reconciliation with the database works without the AI |
| [008](docs/probes/008-loading-draft-into-postgresql.en.md) | Does it fit into PostgreSQL on a home PC? | 2.13 M records, 5.02 M names and 45.4 M link candidates load in 67 s and take 5.8 GB; the neighbours of a knowledge are found in 1–2 ms |
| [009](docs/probes/009-route-for-a-question.en.md) | How to build a route for a question? | The AI writes the route itself, then the named knowledge is reconciled with the database; graph search is not needed for this |
| [010](docs/probes/010-schema-in-database.en.md) | Does the table schema work? | The data of probes 007 and 009 went in without loss; a reload of the draft keeps knowledge ids and does not touch the author's layer |
| [011](docs/probes/011-finding-knowledge-under-another-name.en.md) | The AI named a knowledge that is in the base under another name: is an embedding model needed to find it? | Not for version 1: plain word search finds it in 80% of cases, a model in 74–79%, both together in 90%. A default pgvector index silently lost a third of the answers — the first numbers of the probe were wrong and had to be redone with exact search |
| [012](docs/probes/012-names-dropped-by-parsing.en.md) | Are the weak spots of probe 011 a matter of the search or of how the data was processed? | Mostly of the test set: 365 of the 594 misses are names not in Cyrillic; on names of the same knowledge word search finds 93%. The parsing did drop link texts and bold names: they add only 2–3 points to the search, but a link text names the right knowledge first in 94.5% of cases and in 14 of 17 real names from the AI |
| [013](docs/probes/013-wikidata-for-the-whole-base.en.md) | What does the short Wikidata dump give the whole base, and what does it cost to parse? | 43.8 GB (1.08 TB of text) is parsed in 53 minutes by 19 processes and loaded in 80 s. The kind of a knowledge is obtained for all 1.85 M articles; concepts are in the remaining 8.9%. Wikidata adds few names (+2.3 points) and its links are a passport, not a way on: half of the pairs are not in the text of the article |
| [014](docs/probes/014-walking-the-graph.ru.md) | Is it convenient to walk the graph of the real database: 1.85 M knowledge items, 45 M candidate links? | Yes: a page over the database opens a knowledge in 0.1 s; half of all knowledge has at most 15 candidate links, 3% more than a hundred (Russian only) |
| [015](docs/probes/015-game-concept.en.md) | How does a person find their way in the atlas if it is a game and not a page? | A playable 3D concept — a sky of expeditions, three ways on from a star with the rest on request, the card as a modal window, names of links on hover, a cursor of its own. After three versions the author accepted the design for version 1 |
| [016](docs/probes/016-rule-for-concepts.en.md) | How to decide for every article whether it is a concept, without an AI call per article? | The AI labels the 2,127 most frequent Wikidata classes once, and an article takes the kind of its nearest labelled class. 97.7% of 1.85 M articles get a kind in a minute and a half; 93.6 thousand are concepts (5.1%). 374 of 388 are right in the samples |
| [018](docs/probes/018-first-three-ways.en.md) | Which three ways to show first from a knowledge before the AI has written its card? | An order by reader transitions, a link back and the first paragraph matches the choice of the AI in 51% of the first three; a correction for the kind of a knowledge gives 57%. Forced variety drops it to 44%. The rule is one function in the database, 2–10 ms |
| [019](docs/probes/019-wikidata-aliases-in-the-registry.en.md) | Which Wikidata aliases can go into the registry of names without spoiling what it already knows? | Of 1.39 M aliases the registry already knew 78%; 195 thousand names of 127 thousand articles are added, 61 thousand that coincide with a disambiguation page are held back. The name lookup stays at fractions of a millisecond; +2.0 points on the test set |
| [020](docs/probes/020-areas-of-knowledge.en.md) | How to arrange areas of knowledge so that they are assigned on their own? | Three axes instead of one tree: theme, place, time. The theme is 18 large areas and 6.5 thousand area nodes that Wikidata itself names. The large area by the sum of the votes of Wikidata, the categories and the links is right for 92% of the articles (81% of the concepts); 1.85 M articles take a minute and a half. The proposal waits for the author's decision. |
| [021](docs/probes/021-web-graphics-ceiling.en.md) | Is a browser enough for a high-quality picture, or is a desktop engine needed? | One scene on three.js through WebGPU: a volumetric nebula that flows, 400 thousand GPU stars, a shader star, a loaded model with real materials; a frame costs 6.7 ms in 1080p on an RTX 3080. The author: "the quality itself reaches the bar" — the client stays on the web |
| [022](docs/probes/022-maximum-of-the-picture.en.md) | What else does the web give when the task is to squeeze everything out of it? | A "Maximum" tier: the star's light through the dust, the nebula lighting the model, shadows, temporal anti-aliasing, lens effects; 10.2 ms per frame in 1080p, 33.9 ms in 4K. The author barely saw a difference — moving on |

Proposals built on these measurements:

- [`docs/concept/model-01-proposal.en.md`](docs/concept/model-01-proposal.en.md) — the data model: a reloadable draft from dumps and an author's layer that only grows.
- [`docs/concept/model-02-table-schema.en.md`](docs/concept/model-02-table-schema.en.md) — the table schema; SQL in [`prototype/tools/probe_schema/schema.sql`](prototype/tools/probe_schema/schema.sql).
- [`docs/concept/analysis-02-language-and-database.en.md`](docs/concept/analysis-02-language-and-database.en.md) — will a different language or a graph database be needed later; with measured graph walks in PostgreSQL.

## Decided so far

- Stack: .NET, PostgreSQL, a web interface. One developer, minimal budget.
- Generation: Claude Code in non-interactive mode on an existing subscription, no API budget.
- Two layers in the database: the draft from dumps is reloaded, the author's layer only grows.
- A knowledge id is issued once; a reload recognises a knowledge by its Wikipedia article id.
- Showing the whole graph at once is not an option; the accepted proof of concept enters through a question.
- Game mechanics (rarity, collections) are not part of version 1.

## How the work is organised

- **The author decides, the assistant proposes and implements.** The assistant is Claude Code. Every proposal is a short document that can be approved or rejected.
- **Decisions and hypotheses are kept apart.** Whatever the assistant proposed stays a hypothesis until the author approves it in so many words. The log of decisions is [`docs/concept/discussion-02-claude.ru.md`](docs/concept/discussion-02-claude.ru.md) (Russian).
- **A constitution above everything else.** The author's standing decisions are collected in [`docs/constitution.en.md`](docs/constitution.en.md): each article has its source. Specs, architecture decisions and code may not contradict them; only the author can amend them.
- **A probe before a decision.** A question, one-off code, a measured answer, and a list of what the probe did not show.
- **Specifications before product code.** Code in `src/` cannot be changed without an approved spec; a hook enforces it ([`docs/process/sdd.ru.md`](docs/process/sdd.ru.md), Russian).

## Repository map

| Path | What is there |
|---|---|
| [`docs/roadmap.en.md`](docs/roadmap.en.md) | Where the project is and what comes next |
| [`docs/constitution.en.md`](docs/constitution.en.md) | The principles that every spec, decision and line of code must follow |
| [`docs/adr/`](docs/adr/README.md), `docs/code-design/`, `docs/db-design/`, `docs/analysis/` | Architecture decisions, code and database standards, glossary and use cases |
| `docs/backlog.ru.md` | All features and ideas: decided, hypothesis, idea, postponed (Russian) |
| [`docs/data.en.md`](docs/data.en.md) | Everything about data: what is on disk, what can be downloaded, what it costs |
| `docs/concept/` | Concept, data model proposals, analyses, the log of the author's decisions |
| `docs/probes/` | Probes with results |
| `reports/`, `research_notes/` | Two deep analyses (feasibility; sources of the base) with source notes |
| `prototype/` | Throwaway pages and probe code; not the final architecture |

## Languages

Code, the database and commit messages are in English. Documents that matter to an outside reader have two versions with one name: `name.en.md` and `name.ru.md`. The author reads and approves the Russian version; the English one mirrors it. The decision log, old concept versions and source notes are in Russian only. The content of the atlas itself is in Russian.
