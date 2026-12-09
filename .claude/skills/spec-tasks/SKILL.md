---
name: spec-tasks
description: Break the plan of an approved spec into tasks and keep the task list current during implementation. Use after /spec-plan, before writing product code, and whenever a task is finished or a new one turns up.
argument-hint: "[spec number]"
---

Write or update the tasks of a spec: $ARGUMENTS

1. Read the spec and `docs/specs/<side>/XNNN-short-name/plan.ru.md`. No plan - run `/spec-plan` first.
2. Copy `docs/specs/_template-tasks.ru.md` to `docs/specs/<side>/XNNN-short-name/tasks.ru.md` and fill it in:
   - one task is one verifiable step: it names the files and the check that closes it;
   - tasks are grouped by use case and each group names the acceptance criteria it covers; every criterion is covered;
   - order inside a use case: schema and migration, then the slice, then the test;
   - the first use case goes end to end before the second starts;
   - a backup of the author's layer is a task of its own before any task that changes the schema `atlas`.
3. Check the three documents against each other before committing: every acceptance criterion has a change in the plan and a task; no task does something the spec does not ask for; nothing contradicts the constitution. Fix what is yours; a gap in the spec goes to the author.
4. Commit: "Tasks for spec XNNN". Push.

During implementation:

- Tick a task in the same commit as its code, and only after its check has passed.
- Something the plan did not foresee goes into "Что всплыло по ходу" and, if it is work, becomes a new task. If it changes behaviour, stop and tell the author: that is a spec change.
- When the "Завершение" group is ticked, run the `spec-reviewer` agent and report to the author.

## Models (skill `orchestration`)

The task list is written by Opus. Implementation: one agent with `model: "sonnet"` per task, tasks whose files do not overlap may run in parallel; you review each result before marking the task done. A task stuck after two honest attempts goes to an agent with `model: "fable"`. Every commit of code is checked by GPT automatically (skill `cross-check`).
