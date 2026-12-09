---
name: spec-plan
description: Write the implementation plan for an approved spec - how it will be built. Use after the author has approved a spec and before writing tasks or code.
argument-hint: "[spec number]"
---

Write the plan for a spec: $ARGUMENTS

The author decided that work goes by spec, plan and tasks (discussion 2, section 67).

1. Read the spec. Its status must be "утверждена"; if it is a draft, stop: run `/spec-clarify` and wait for the author's approval. Planning a draft is allowed only if the author asked for it; then say on the first line of the plan that the spec is not approved.
2. Read what the plan stands on: the constitution, the ADR registry and the ADRs that apply, `docs/code-design/backend.ru.md`, `docs/code-design/frontend.ru.md`, `docs/db-design/standards.ru.md`, the glossary. Load the `backend`, `db-design` or `frontend` skill for the parts you plan.
3. Look at the real state before planning: the schema in the database, the code in `src/`, what the PoC in `prototype/service/` already does. Check versions and APIs of libraries instead of remembering them.
4. Copy `docs/specs/_template-plan.ru.md` to `docs/specs/<side>/XNNN-short-name/plan.ru.md` (side `backend` or `frontend`, number like `B001`) and fill it in:
   - every acceptance criterion is covered by a change and by a check;
   - data: tables, migrations, what happens to the rows already in the author's layer, the backup before a schema change;
   - tests run on a copy of the database, never on the working one;
   - risks and what was not verified.
5. The plan says how, the spec says what. If planning shows the spec is wrong or incomplete, do not patch it in the plan: tell the author; a change of behaviour is a new version of the spec and a new approval.
6. A structural decision that no ADR covers is written as an ADR (`/adr-new`), not hidden in the plan. A deviation from a standard is a change to the standard or an ADR.
7. Commit: "Plan for spec XNNN". Push.
8. Send the plan to the author with three lines: what will be built, the decisions in it that are yours to cancel, what is risky. Do not start the code until the author has answered on the plan.
9. Then `/spec-tasks`.

## Models (skill `orchestration`)

The "how we build" part (structure, data access, boundaries, risks) is written by an agent with `model: "fable"`; the rest by Opus. After the commit GPT checks the plan automatically (skill `cross-check`); by the author's decision (§88) the plan does not wait for the author once the check is handled.
