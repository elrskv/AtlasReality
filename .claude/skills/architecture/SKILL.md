---
name: architecture
description: How architecture decisions are made and recorded in Atlas of Knowledge - ADRs, standards, what the author has decided versus what is the assistant's hypothesis. Use when a structural choice comes up (a new library, a new project or process, a change to layering, data access, caching, API shape, the client stack), when planning a spec, or when the task seems to contradict an accepted ADR or a standard.
---

# Architecture of Atlas of Knowledge

## Where things are

| Question | Document |
|---|---|
| Which principles may nothing break? | `docs/constitution.ru.md` - the author's standing decisions; above ADRs, standards and specs |
| Why is the product built this way? | `docs/adr/` - one decision per file, index in `README.ru.md` |
| How do I write code and schema once the decision is made? | `docs/code-design/`, `docs/db-design/` |
| What are the words and the use cases? | `docs/analysis/` |
| What are we building and how is it accepted? | `docs/specs/` |
| What did a measurement show? | `docs/probes/` |
| What did the author actually say? | `docs/concept/discussion-02-claude.ru.md`, by section number |

## Rules

- **The author decides, the assistant proposes.** An ADR is "accepted" only on the author's words, with the discussion section cited. Whatever the assistant added lives in the "assistant's proposals" part and stays a hypothesis.
- **"Decide yourself"** (discussion 2, sections 41 and 64): when the author hands a choice over, choose, record the choice and its reason as an ADR with the status "chosen by the assistant; the author can cancel it", and do not ask again.
- **Do not ask the author to judge individual cases.** Bring a rule and a few examples (section 39).
- **Be critical.** Do not agree automatically; name the cost of an idea, including the author's. Say when something is likely unnecessary for one user on one PC, and what it costs to keep the door open anyway.
- **One developer, minimal budget.** Prefer the boring option. No new process, project, container, queue, second database or abstraction until a use case needs it. Record what would make you reconsider.
- **An accepted ADR is not rewritten.** A changed mind is a new ADR; the old one becomes "superseded".
- **A spec refers to ADRs and standards and does not retell them.**

## When a structural choice comes up

1. Check `docs/constitution.ru.md` and `docs/adr/README.ru.md`: is it already decided? If the task contradicts an article of the constitution, an accepted ADR or a standard, stop and tell the author; do not make a silent exception. An article can only be changed by the author (the `constitution` skill).
2. Check the facts instead of remembering them: library versions, licenses, support for .NET 11, what a probe measured.
3. If the choice is new, write an ADR with `/adr-new`: context, the options with their costs, your recommendation, and what is needed from the author - ideally one word.
4. Update the standard that the decision changes, in the same commit.

## Facts worth remembering

- Stack named by the author (section 63): .NET 11, feature slices, MediatR, EF Core, CQRS with commands and queries and a seam for replicas, Minimal API, `IDistributedCache`, SOLID as needed, no anti-patterns.
- Two layers in the database: `atlas` (author's, only grows, must not be lost) and `draft` (reloaded as a whole).
- The client is a thin web client over `/api`; the service does not depend on which client draws the sky.
- The AI is the `claude -p` command on the author's subscription, model Sonnet; no API budget.
- OMC is an execution tool inside this process, not a replacement for it: no product code without an approved spec, and only the author approves and accepts.
