# CLAUDE.md

Atlas of Knowledge (repository AtlasReality): the author's personal tool for exploring human knowledge — a semantic graph, AI explanations, a 3D sky you fly through. **This file is capped at 125 lines (author, §129).** Put detail into the documents it points to, never here. The full older text: `docs/process/project-notes.ru.md` (prototype, probes, data, history) — read it when you touch those.

## Read first

- `docs/roadmap.ru.md` — stage, what is being done now, what is next. Update on every shift.
- `docs/constitution.ru.md` — the author's standing principles; above specs, ADRs, standards and code. Only the author changes it; the assistant keeps it current (skill `constitution`). A task against an article: stop and name the article.
- `docs/concept/discussion-02-claude.ru.md` — the journal of the author's decisions, by section (§N). The newest section wins. Take the next number from the file on disk.
- Specs: `docs/specs/backend/README.md` (B001…), `docs/specs/frontend/README.md` (F001…); plan and tasks sit in a folder next to each spec.
- `docs/adr/README.ru.md` — architecture decisions. Standards: `docs/code-design/backend.ru.md`, `docs/code-design/frontend.ru.md`, `docs/db-design/standards.ru.md`. Words: `docs/analysis/glossary.ru.md`.
- Registers: `docs/backlog.ru.md` (ideas), `docs/tech-debt.ru.md` (TD-NN), `docs/bugs.en.md` (BUG-NNN), `docs/data.ru.md` (data on disk).
- Process: `docs/process/sdd.ru.md`, `delegation.ru.md`, `roles.ru.md`. Probes: `docs/probes/`.

## The author and the language

- The author is a Senior .NET backend developer / team lead: write about code for a developer. He reads documents and decides; proposals and all implementation are the assistant's. Be a partner: judge ideas critically, keep his decisions apart from your hypotheses — what he has not said is a hypothesis.
- **Only the product-owner session talks to the author in Russian.** Every other session speaks and thinks in English, also to the author in its own window (§149, mandatory). Code, comments, commits, skills, messages between sessions are English; his words are quoted verbatim in Russian.
- Documents come in two versions under one English name: `name.ru.md` (he reads and approves it) and `name.en.md` (for documents worth showing to investors or employers; edit both in one commit). Atlas content is Russian only.
- Do not make him judge single cases (§39): technical rules you decide yourself and record as his to cancel (§41, §88); rule-level questions go to him briefly, at most five at once.

## Roles and sessions (§119)

- Product owner — the author; his desk is the product-owner session (skill `product-owner`). It writes no code and no specs; it records decisions, queues tasks, relays. **Everything for the author goes through it**: other sessions send questions and reports there by SendMessage and do not wait for him in their own session.
- Backend session — service, database, migrations, B specs, standards `backend` and `db-design`. Frontend session — the sky (`src/sky`), F specs, standard `frontend`. The boundary is the API contract in the backend specs; a session never edits the other side's spec or code.
- Architect — agent `architect` (Fable): before a spec's plan and for any decision across both sides. Tester — session AtlasReality-QA / agent `tester` (Sonnet, skill `testing`): tests the spec as a user, writes test cases and autotests, keeps `docs/bugs.en.md`, never fixes product code.
- "Ready" reaches the author only after the tester, with no open `blocker` or `major`.
- Models (skill `orchestration`): Fable — architecture and arbitration; Opus — specs, plans, review; Sonnet — implementation, probes, testing; Haiku — search, summaries, translation. Fable out of limit: Opus does it, marked for a later Fable pass.

## Process (SDD)

- Order: spec draft → clarify-check → blind check → author's approval → plan → tasks → code → review → tester → acceptance. Skills: `/spec-new`, `/spec-clarify`, `/spec-plan`, `/spec-tasks`; `/spec-approve` and `/spec-accept` are the author's words only.
- An approved spec is never edited silently: a behaviour change is a new version and a new approval. Every spec has a "check against the constitution" section.
- Product code lives in `src/`; the hook `.claude/hooks/spec_gate.py` blocks edits there without an approved spec — do not bypass it. Code of probes (`prototype/`) is never moved into `src/` (article 27).
- Blind check is GPT's (Codex, skill `cross-check`), automatic after a commit; caps: 40 a day, 3 per document in 24 h. Caps reached or GPT down: Fable reviews instead, then Opus, then Sonnet — a review never blocks work (§189); mark "not checked by GPT" for a re-check (§99–100).
- A probe (`docs/probes/NNN-*.ru.md`): a question, throwaway code in `prototype/`, a recorded result. For looks, the game loop and measurements.
- The author's decision goes into the journal and is committed at once, with its consequences (constitution, backlog, registers). Approval and acceptance are separate commits.
- OMC (`oh-my-claudecode`) is a tool inside SDD: its code-writing modes only within an approved spec, multi-agent modes only on the author's word. Never run `omc-setup --global`.

## Never without the author's consent

- **Data (§35).** No `drop schema`, `drop database`, `truncate` in `atlas`, `schema.sql`, `docker volume rm`, `docker system prune --volumes`, Docker reset. Schema `atlas` changes only by a product migration, after a fresh verified backup of the author's layer and a run on a restored copy. Tests and agents never touch the working database.
- **Firewall, network, Windows services, `alter system`.** He confirms the administrator window himself; never click it, never route a refused action through another session.
- **Downloads and packages.** Only what he allowed. No domain, no outside service, nothing exposed to the internet (§123).
- **The repository is public.** Nothing private in commits; the database password never appears in chat or in git; data lives in `data\` (outside git).
- **MediatR is pinned `[12.5.0]`** (ADR 0005): never upgrade to 13+ (commercial licence). FluentValidation `[12.2.0]`, Swashbuckle UI `[11.0.1]`.

## Git

- Remote `origin`: fetch from GitLab `https://gitlab.com/eldimonchik/atlas-reality.git`, push to GitLab and the public mirror GitHub `https://github.com/elrskv/AtlasReality.git` (§187); branch `main`, tags pushed to both. The repo's local identity is a GitLab noreply address; the machine's global identity is the author's job — keep it out of commits here.
- Several sessions share one checkout and one index. **Commit only with explicit paths** (`git commit --only -m … -- <paths>`), after `git pull --ff-only` and `git diff <file>` of every shared file: every changed line must be yours.
- Commit messages in English, ending with the Co-Authored-By line. `[no-cross-check]` in the message skips the automatic GPT check — for journal entries and trivial edits only.

## Environment (the author's PC, Windows 11, RTX 3080)

- **Database:** Windows service `postgresql-x64-19` (PostgreSQL 19) on `127.0.0.1:5433`, files in `D:\Postgres\18`; password in `data\pg\postgres-password.txt`. Working database `atlas_probe`: schema `atlas` — the author's layer (only grows, irreplaceable), schema `draft` — reloadable from dumps. Copies for tests: `atlas_test`, `atlas_try`; the prototype's copy `atlas_proto`. psql: `D:\Postgres\18\bin\psql.exe`.
- **Backup:** `powershell -File prototype\tools\db_backup\backup.ps1 -Scope author|full`; verify with `verify.ps1 -Name <file>`. Copies sit on the same disk as the database.
- **Migrations:** `dotnet run src/tools/add-migration.cs -- <Name>`; from `src/Atlas.Api`: `dotnet run --no-launch-profile -- migrate --database <name>` (a copy first; `--compare` checks).
- **Service (product):** four assemblies of clean architecture — `Atlas.Domain`, `Atlas.Application`, `Atlas.Infrastructure`, `Atlas.Api` (+ `Atlas.Tests`); .NET 11, Minimal API, MediatR/CQRS, EF Core; a folder per scenario; exceptions and one handler → ProblemDetails (ADR 0001–0010).
- **Sky (product):** `src/sky` — TypeScript, three.js WebGPU with TSL, Vite, Preact. PC — WebGPU; the phone on the web — a simple mode (WebGL 2) over plain http at home (§124, article 26). The sky is a 3D game, not a web page: design it as a game.
- **Servers** are configured in `.claude/launch.json`. `product` 5090 (writes the author's layer) and anything on the working database start only through `preview_start`. Test servers on database copies (5091–5097, 5173–5175, 5190–5193, `qa-*`) may also start in the background from the shell with the same settings (§172): whoever starts one stops it. `product` 5090 (writes the author's layer); `product-test` 5091 (replay AI), `product-test-ai` 5092 (real AI), `product-test-nosky` 5094 — these cannot write; `product-test-write` 5093 (its own copy `atlas_try`); `sky-stub` 5173, `sky` 5174, `sky-ai` 5175; `graphics` 5084 is the frontend's dev server while it works. Prototype: `service` 5080 and its test instances 5081–5083. Do not stop a server you did not start.
- **Never click the prototype's sky in working mode** (`/` without `?dry`) when checking: it writes to the author's layer.
- **AI in the service:** `claude -p`, model Sonnet, by the author's subscription (shared with his job — spend it with care); the service finds the executable inside the Claude app. Without it: replay mode.
- **Home network:** the PC's address is given by the router and changes (.9, .8, .2 so far); check `ipconfig`, the service finds it itself. The firewall rule for 5090 is Private profile + home subnet only.
- **Docker** holds only pgAdmin (`atlas-pgadmin`, `http://127.0.0.1:5050`). The probe 011 vectors and the embedding models were deleted on the author's word (§162); delete nothing more there without it.
- Node.js: `C:\Program Files\nodejs`. After running `dotnet` through Bash with `cd`, return the shell to the repository root: hooks are called by relative path.
- Plugins (project scope): `oh-my-claudecode@omc`, Microsoft `dotnet`, `dotnet-data`, `dotnet-aspnetcore`, `dotnet11`; `dotnet-test` is installed but off.

## What the product is (the author's decisions; the constitution has them all)

- Version 1 is for the author alone: to satisfy his curiosity instead of typing prompt after prompt. The engine is curiosity; rarity, collections and signatures are out of version 1. Not an educational product.
- The unit is a Knowledge (a term, phenomenon, theory, question…). People, places and works are knowledge too. A question is a separate record.
- Entry is a question; the AI answers with a route of several knowledges shown as a constellation; the author flies between stars, opens a card, follows links. The whole graph is never shown at once.
- Wikipedia dumps are the frame, Wikidata the passport and the kind of a knowledge; links are built in a mixed way — candidates from article links, the AI chooses and adds; after each generation the text is reconciled with the database without asking the author.
- Content is marked as made by AI; perfect accuracy is not the goal (§25). The card is written by the AI on a button, not on entry (§53).
- Local application: .NET + PostgreSQL + web client; the phone over the home network, never from outside.

## Current state (11 December 2026 — the roadmap and the spec registers are the truth)

- B001 accepted (v0.1.0); B001 1.3 approved, in code. B002 1.1 approved: stage 1 done, stage 2 (home address over http) waits for F001 1.2.
- F001 1.1 implemented, open camera bugs BUG-003/004; F001 1.2 (simple mode for the phone, first screen is the question window, §127) is a draft.
- Next: the card — B003 + F002, together with verification and accuracy.
