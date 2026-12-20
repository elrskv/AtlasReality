# Constitution of the Atlas of Knowledge project

- **Version:** 0.12.1
- **Date:** 9 December 2026
- **Status:** compiled by the assistant at the author's word (discussion 2, §66), amended by §67, §69, §74, §78, §88 and §93. Every article is a decision the author has already made, with its source. The author has not read the selection of articles or their wording
- **Russian version:** [`constitution.ru.md`](constitution.ru.md)

## What this is

A short set of principles that specs, ADRs, standards and code must follow. The articles hold only the author's decisions that last and that constrain future work. There are no hypotheses of the assistant in the articles.

References such as §12 point to the discussion log: [`concept/discussion-02-claude.ru.md`](concept/discussion-02-claude.ru.md) (Russian). "Context v0.1" is [`concept/context-v0.1.ru.md`](concept/context-v0.1.ru.md) (Russian). The author's words are quoted in translation.

| Document | What is in it |
|---|---|
| Discussion log | Everything the author said, in order. The source for everything else |
| **Constitution** | Principles: what no spec may break |
| Concept | What the product is meant to be; decisions and hypotheses together |
| ADR ([`adr/`](adr/)) | One decision about how the product is built, and its reasons |
| Standards ([`code-design/`](code-design/), [`db-design/`](db-design/)) | How to write code and schema |
| Spec ([`specs/backend/`](specs/backend/README.md), [`specs/frontend/`](specs/frontend/README.md)) | What we are building and by what criteria the work is accepted |

**Precedence:** the author's words in the log → the constitution → ADRs → standards → specs → code. A lower document does not contradict a higher one. If the wording of an article differs from the log, the log is right: the article is corrected.

## Articles

### I. Product

1. **Version 1 is for the author only.** "v1 is made exclusively for me and for my convenience in satisfying my curiosity" (§12). Authorship of discoveries and multiple users are not built into version 1 (§5).
2. **Pleasure, not learning.** "this is not an educational product. it is a convenient product" (§3).
3. **The next interesting thing is ready in advance.** The author does not write request after request: topics are prepared and lead further by links (§3).
4. **Not monotonous.** Bare text, "a card and links", will not do; visual expressiveness is part of version 1 (§5).
5. **The atlas is a 3D game.** "I am building a 3D game", "I need a beautiful, convenient game" (§43, §44). It needs game design, not web page design.
6. **The whole graph is never shown at once** (§17).
7. **Game mechanics are outside version 1.** Asked whether to bring back rarity, collections and signatures, the author answered: "not for now. I only want to work out the visual part" (§45). There is no earning from them (context v0.1).
8. **A local application.** From a phone it opens over the home network, not from outside (§9, §11).

### II. Knowledge

9. **The base unit is a Knowledge.** It is an identifiable node, not necessarily a true statement. The structure of knowledge is stored, not ready-made articles; an AI explains (context v0.1).
10. **The content is made by an AI, and that is visible.** Scientific accuracy matters: the reader trusts the content and understands that it was made by an AI and may need checking (§6). Perfect accuracy is not the goal; the mark "made by an AI and checked by it" stays in the product (§25). While there is no second pass in which the AI checks the content, the mark is "made by an AI" (§93).
11. **Wikidata is the passport, the AI builds the graph.** Wikidata gives a knowledge its passport; checking facts against Wikidata comes later, in its own spec (§150); the links for moving on are built by the AI (§13); while a knowledge has no card, its first ways come from a rule over the article's links, without the AI (§114); if the rule gives no ways, the AI proposes them on a button (§184). After every generation the text is reconciled with the database (§27). The AI writes the route for a question on its own, then the knowledge it named is reconciled with the database (§37).
12. **The author is not asked constantly.** "that way I will never build the Atlas" (§39).

### III. Data

13. **The data in the database must not be lost.** "we must not lose these databases with the data" (§35). Backups and prohibitions are in `CLAUDE.md`, the section on data that must not be lost.
14. **Two layers.** The draft built from dumps is reloaded; the author's layer only grows (§28). The number of a knowledge is issued once (§31).
15. **Language.** Everything is in English except the author's communication with the assistant (§31). The content of the atlas in the author's version is in Russian only (§32). The interface supports localisation from the start: interface texts and service messages are not hard-coded, the first language is Russian (§114).
16. **Documents come in two versions.** One name with the locale appended: `name.ru.md` and `name.en.md`; the author reads and approves the Russian one (§34). What is translated is what has value for a potential investor or employer (§38).
17. **Only what is permitted is downloaded.** Every new dump needs the author's separate permission (§21, §24, §41).

### IV. Work

18. **The author approves, the assistant proposes and builds.** Proposals and all implementation are on the assistant (§20). The author decides the product's goals, the constitution and what goes into a spec, and accepts work by its result. Standards, technical ADRs, plans and tasks the assistant accepts itself after a blind check by a model from another vendor; only substantive disagreements go to the author. When our caps on GPT checks are reached or the ChatGPT subscription limit is spent, Fable does the check; when Fable is out of its limit, Opus; when Opus is out too, the work waits for the check (§99). What the author has not read stands until the author cancels it (§87, §88; [delegation](process/delegation.ru.md), Russian).
19. **The assistant is a partner, not an executor.** It assesses ideas critically and keeps the author's decisions apart from its own hypotheses (context v0.1). What the assistant proposed stays a hypothesis until the author approves it.
20. **The work goes by spec, plan and tasks.** "we work by spec, plan, tasks" (§67). Product code is written only by an approved spec; only the author approves the spec and accepts the work, plans and tasks do not wait for the author's word (§88; [SDD process 1.0](process/sdd.ru.md), Russian; approved on 29 November 2026). Before approval a spec passes a check for ambiguities — the clarify-check (§67). What is judged by eye and by hand goes as a probe. Backend and frontend specs are separate — their own folder, registry and numbering; a spec describes one side, a feature on both sides is two specs linked by the API contract (§78).
21. **Everything is kept in documents.** The stage, plans, features, ideas and decisions are written down in `docs/` and do not stay in the chat (§21).
27. **The prototype is for ideas, the product is written from scratch.** "let's write the service from scratch. our prototype is not fit. let the prototype develop for ideas. the real service will develop here" (§74). Prototype code is not carried into the product. The author's working layer belongs to the product; the prototype runs on its own copy of the database (§74). The front is written from scratch too; the prototype is referenced for its graphics, not for its code: "it was a prototype, anything could be done there" (§82).

### V. Engineering

22. **The service stack.** .NET and PostgreSQL (§11); .NET 11, feature slices, MediatR, EF Core, CQRS with commands and queries, Minimal API, `IDistributedCache` (§63). Details and reasons are in [ADRs 0001–0004](adr/README.md).
23. **SOLID as needed; anti-patterns are ruled out** (§63). The front is written "with an emphasis on code quality" (§82).
24. **One developer, a minimal budget** (context v0.1). The AI runs on the existing subscription, with no separate API budget (§5, §10); the default model is Sonnet (§11).
25. **Tests run on a copy of the reference database.** Which database is the reference one, the author will decide when version 1 is released (§67).
26. **The client's graphics are of high quality.** Both the 3D models themselves and the picture as a whole; the client stack is approved with this in view (§67). The game is meant for devices with a graphics card: on them the sky is drawn with WebGPU (§111). For the phone on the web a simple mode stays; the sky is not built for the phone's GPU (§124).

## What the articles do not hold

**Open with the author.** An article appears when the author decides.

- What in the sky has to be a 3D model. The author has named no required model; the player's ship is the author's idea (§69).
- Whether game mechanics return after version 1.

**The assistant's readings.** The work follows them, but they are not articles: the author has not approved them and can cancel them.

- "Decide yourself" as a way of working (§41, §51, §64): the assistant chooses a rule of a technical level on its own and records the choice and its reason.
- From §39: the product has no mandatory "awaiting review" queues; the author is given a rule and examples to judge, not individual cases.
- From §25: for version 1 the rungs "made by an AI" and "rechecked by an AI" are enough.
- From §67 and §35: while there is no reference database, tests run on a copy of the present one; tests never go to the working database.
- From §67 and §39: the clarify-check does not become a stream of questions — only rule-level questions go to the author, in one batch.
- The settings of the author's PC (firewall, system) change only with the author's consent (§43, §54).
- The repository is public: passwords, home network addresses and the content of the author's layer do not get into it.
- Commit messages are in English (from §31).
- From §74: "here" means this repository, `src/`; what was liked in the prototype comes into the product through a spec, not as code; the findings of probes are material for specs.
- From §69: the client stays on the web. About the picture of probe 021 the author said "the quality itself reaches the bar"; that this is a decision about the platform is the assistant's reading ([ADR 0006](adr/0006-frontend-stack.en.md)).

**Particular decisions.** How the product is built is in the ADRs; the look of the sky, the controls and the card are in [`concept/design-01-game-design.en.md`](concept/design-01-game-design.en.md); the rules for data are in the probe documents and in `CLAUDE.md`.

## How the articles are checked

- **A spec.** Its section "Check against the constitution" names the articles it touches. A spec does not break an article "as an exception".
- **An ADR and a standard.** They do not contradict the articles. A decision that does is a question to the author about an amendment, not an ADR.
- **An implementation.** The `spec-reviewer` agent checks the code against the articles that can be verified from code and behaviour.
- **A contradiction is found.** The work stops; the author is told the article and what contradicts it. The author decides.

## Amendments

- **Only the author can change the articles** — by a word in the discussion. The assistant adds no principles of its own.
- **The order.** The author's words are recorded in the log as a new paragraph. Then the article is edited, in both language versions. Then the version and a row in the table below. All in one commit.
- **A later word of the author is stronger than an article.** The article is edited, not the word.
- **After an amendment** the assistant checks the ADRs, the standards and the specs not yet approved, and tells the author what now contradicts. An approved spec is not edited silently: it needs a new version.
- **The assistant maintains the constitution.** It checks every decision of the author: is it a principle or a particular decision. A principle goes here, in the same commit as the log entry.
- **Versions.** Until the author has read and approved the compilation — 0.x. After that — 1.0. From then on: the first number — an article is removed or changed in meaning; the second — an article is added; the third — the wording is corrected.

## Amendment log

| Version | Date | What changed | Basis |
|---|---|---|---|
| 0.1 | 08.12.2026 | The first compilation: 24 articles from the author's decisions between 29 November and 8 December 2026 | §66 |
| 0.12.1 | 20.12.2026 | Article 11: if the rule over the article's links gives no ways, the AI proposes them on a button | §184 |
| 0.12 | 11.12.2026 | Article 11: checking facts against Wikidata is put off to its own spec; reconciling names with the database after each generation stays | §150 |
| 0.11 | 11.12.2026 | Article 26: a simple mode stays for the phone on the web; work for the phone's GPU is wound up; the https requirement for the phone is dropped | §124 |
| 0.10 | 10.12.2026 | Article 11: before the card the first ways come from a rule over links. Article 15: the interface supports localisation from the start | §114 |
| 0.9 | 10.12.2026 | Article 26: the game is meant for devices with a graphics card - WebGPU only, the phone over https | §111 |
| 0.8 | 09.12.2026 | Article 18: when our caps on GPT checks are reached, Fable does the check, then Opus; without them, wait; the same when the ChatGPT subscription limit is spent | §99, §100 |
| 0.7 | 09.12.2026 | Article 10: while there is no second pass in which the AI checks the content, the mark is "made by an AI" | §93 |
| 0.6 | 09.12.2026 | Articles 18 and 20: the author decides goals, the constitution and the scope of a spec and accepts by result; standards, technical ADRs, plans and tasks are accepted by the assistant after a blind check by another model; what is unread stands until the author cancels it | §88 |
| 0.5 | 09.12.2026 | Article 27: the front is from scratch too, the prototype is referenced for its graphics, not its code. Article 23: the front is written with an emphasis on code quality | §82 |
| 0.4 | 09.12.2026 | Article 20: backend and frontend specs are separate | §78 |
| 0.3 | 09.12.2026 | New article 27 (in "Work"): the prototype is for ideas, the product is written from scratch; the prototype runs on its own copy of the database | §74 |
| 0.2.1 | 09.12.2026 | No article changed. The client platform moved from the open list to the assistant's readings; the question about models narrowed: none is required, the player's ship is an idea | §69 |
| 0.2 | 08.12.2026 | Article 20: work by spec, plan and tasks, a clarify-check before approval. New articles: 25 — tests on a copy of the reference database, 26 — high quality of the client's 3D graphics. The client stack and the question about models are added to the open list | §67 |
