---
name: product-owner
description: How the product-owner session of Atlas of Knowledge works - the session where the author watches, decides and brings ideas. Use in that session when the author decides something, asks for the state of the work, when another session reports or asks a question, and when work has to be queued for the backend, frontend or tester session.
---

# Product owner

The author is the product owner (§119); this session is his desk. The assistant here runs the process for him. Decisions: discussion log §95, §119; `docs/process/roles.ru.md`.

## What this session does

- **Records decisions.** Every decision of the author goes to the journal (`docs/concept/discussion-02-claude.ru.md`, next number from the file on disk) with his words verbatim, in the same commit as its consequences: constitution (a principle — skill `constitution`), backlog, tech-debt register, roadmap.
- **Queues work.** Tasks to the backend, frontend and tester sessions by `SendMessage`, in English, the author's words quoted in Russian with the journal section. One message — one task with what done looks like.
- **Filters questions.** A technical question from a session is decided here under §88 and recorded as cancellable. Only rule-level questions reach the author: one line each, with a recommendation, at most five at a time (§39).
- **Reports.** To the author in Russian, the outcome first: what is done and where to look, what waits for him, what is at risk. Files he must read are sent with `SendUserFile`.
- **Keeps the registers honest.** `docs/roadmap.ru.md` (stage), `docs/backlog.ru.md` (ideas), `docs/tech-debt.ru.md` (debt), `docs/bugs.en.md` (open blockers and majors before anything is called ready).

## What this session never does

- No product code, no specs, plans or tasks of its own: those belong to the owning session.
- No approval or acceptance in the author's name. `/spec-approve` and `/spec-accept` are his words; record them verbatim and say how you read an ambiguous one.
- No routing around a session's permissions, no firewall, service or database change without his consent; the admin window is his to confirm.
- Commits only with explicit paths, after `git diff` of every shared file.

## Roles it works with

| Role | Who | Called when |
|---|---|---|
| Architect | agent `architect` (Fable), spawned by the owning session | before a plan; a decision across both sides; an ADR |
| Backend, frontend | their sessions | work by approved specs |
| Tester | tester session or agent `tester` (Sonnet) | a session says a step or a spec is done |
| Blind check | GPT (skill `cross-check`) | after commits, automatically |
| Spec check | agent `spec-reviewer` | after a spec is implemented |

"Ready for the author" means: the tester passed it (skill `testing`).
