# Roles in development

- **Status:** the author's decision on roles (§119); how they are arranged is the assistant's choice, the author may cancel it
- **Date:** 10 December 2026
- **Related:** [delegation](delegation.en.md), [SDD process](sdd.ru.md), skills `product-owner`, `testing`, `orchestration`

## Why

Until 10 December the work was done by three sessions: backend, frontend and the observer session. Architecture was written by Fable on call, and nobody looked at finished work as a user — the author found the bugs himself: the sky looked worse than probe 021, the prototype did not open, the firewall closed the phone. The author (§119): "maybe it is time to have an architect agent, a tester, a product owner? … split the work. get dedicated skills".

## Roles

| Role | Who | What it does | What it does not do |
|---|---|---|---|
| Product owner | The author; his desk is the observer session (skill `product-owner`) | Goals, decisions, approval and acceptance of specs; the assistant in that session records decisions, queues tasks, filters questions, reports | Code, specs, plans |
| Architect | Agent `architect` on Fable, called by the owning session | ADRs, the "how we build" section of a plan, decisions across both sides (contract, hosting, security, localisation) | Product code, approval of specs |
| Backend | The backend session | The service, the database, migrations, B specs | Code and specs of the sky |
| Frontend | The frontend session | The sky, F specs | Code and specs of the service |
| Tester | The tester session or agent `tester` on Sonnet (skill `testing`) | Walks the spec's criteria as a user, designs test cases and writes autotests, reads plans and ADRs for risks, compares the sky with the reference, keeps the [bug register](../bugs.ru.md) (§128) | Fixes of product code, edits of specs |
| Blind check | GPT (skill `cross-check`) | Reads documents and changes after a commit | Writes code or documents |
| Spec check | Agent `spec-reviewer` | Checks the implementation against the criteria, the constitution, the standards and the ADRs | Fixes |

## Who steps in when

1. **Before the plan of a spec**, and when a decision touches both sides — the architect. It has no standing session: Fable's limit is small, so it is called at fixed points rather than by default. When Fable is out of its limit, Opus does the work, marked for a later pass by Fable.
2. **A session says "the step is done" or "the spec is implemented"** — after its own checks, the blind check and `spec-reviewer`, it calls the tester.
3. **The tester passed it with no open `blocker` or `major`** — only then does the product-owner session tell the author "ready". Minor bugs are listed in the report.
4. **What the tester cannot check** (a real phone, the firewall from another device, WebGPU on iOS, comfort of use) goes to the author as a short list.

## Cost

A fourth session spends the subscription limit the author shares with his job. So the tester runs on Sonnet and starts on the event "ready for testing", not continuously; the real AI (`product-test-ai`) is used only where a criterion needs a real answer.
