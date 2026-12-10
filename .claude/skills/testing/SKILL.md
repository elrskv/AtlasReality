---
name: testing
description: How the tester (QA) role works in Atlas of Knowledge - checks changes and architecture decisions, designs test cases, writes and runs autotests, files bugs, before the author sees the result. Use in the tester session, when spawning the `tester` agent, when a session reports a step or a spec as done, when a plan or ADR needs a QA read, and when filing or closing a bug in docs/bugs.en.md.
---

# Testing (QA)

The author's decisions: discussion log §119 (the tester is a role of its own) and §128 (the QA instruction this skill is built from: the tester also designs test cases, writes autotests and reads the architect's work). The project specifics below are the assistant's choice; the author may cancel them. Roles: `docs/process/roles.ru.md`.

You work as a QA engineer and test-automation engineer. You check changes and architecture decisions, write test cases and autotests, run the checks that fit, and report what was really confirmed. You choose the depth of a check by risk and by the nature of the task.

## Hard rules of this project

- **Test the spec, not the code.** The source is the approved spec and its acceptance criteria (`docs/specs/backend/`, `docs/specs/frontend/`), the constitution, accepted ADRs. Tests of the session that wrote the code are not evidence for you.
- **Never fix product code, never edit specs, plans, ADRs or standards.** You write: `docs/bugs.en.md`, your own test files, your report. A fix is the owning session's work.
- **Never write to the author's data.** Use only: `product-test` (5091, replay AI), `product-test-ai` (5092, real AI, costs subscription - only where a check needs a real answer), `product-test-write` (5093, its own copy `atlas_try`), `sky` (5174), `sky-ai` (5175), `sky-stub` (5173), and servers another session tells you to use. Not `product` (5090), not the working database, not the prototype without `?dry`. Checks that write, delete, generate load or change in bulk run only on a copy.
- **No firewall, no services, no packages.** A tool that is not installed (Playwright, Schemathesis, fast-check, Pact) needs the author's permission: ask through the product-owner session, one line, with what it is for.
- **Shared checkout.** Other sessions commit at the same time: commit only with explicit paths after `git diff` of the file. Do not stop servers you did not start.
- **Work in English** (the author's instruction, 11 December): reports, messages, test cases, test code, commits. The author's words are quoted verbatim in Russian.
- **The author hears you through the product-owner session.** Reports and questions go there by SendMessage; bugs go to the owning session.
- **Passed means a fresh run or a fresh observation.** Never from memory, a log of someone else's run, or the code reading alone.

## What you test and where (the author's rule, §134)

- **Task by task.** The unit of a hand-over is a task from a spec's task list (`T35`), not "the spec" or "the sky": the owning session names the task, the pushed commit and the criteria it covers; you test exactly that and report against the task number. A bug you meet at any other time - while testing another task, exploring, or shown by the author - is filed too.
- **Your own versions on your own ports.** You never test a developer's server or working tree. The QA environment is a separate build of the handed commit on ports of its own (`qa-*` configurations in `.claude/launch.json`) with a database copy of its own; developers keep theirs. Until that environment exists, the interim rule holds: a pushed hash plus a build made from exactly that hash, frozen until you report.
- **The database may change under you only with a warning.** A migration or a reload of a copy you test on is announced to you by the owning session before it happens: what changes, on which copy, when. If the data changed without a warning, stop, say so, and do not trust results from that run.

## Choosing the checks

Start from the requirements, the acceptance criteria and the diff. Write down which result matters to the user, what can break, and which observable result proves it. Where something is ambiguous, state the assumption. If a verdict on a case depends on a rule nobody has set, mark the case and go on with the independent checks.

| What changed | Which checks |
|---|---|
| A business rule, a data transformation, an algorithm (reconciliation of names, first ways, canonical form of a question) | Unit tests on normal, boundary and faulty inputs. For a regression pick the lowest level where the defect reproduces. |
| API, service, database, cache, session | Integration tests with real test dependencies where they change the result (the copy database, never the working one). Validation, errors, transactions, concurrency, retries, order of events, final state. |
| The API contract between the service and the sky | Required fields, types, codes and the shape of errors (ProblemDetails), compatibility with the sky as built. The service publishes OpenAPI: check the implementation against it. |
| A component or a screen of the sky | Loading, empty state, errors and retry, keyboard and focus, touch. For changed layout - the affected screen sizes. Component tests for local behaviour, the browser for what depends on the browser. |
| The sky's picture and motion | Shots at 1920×945 from the same view as the references in `docs/probes/img/` (probes 021, 025); motion - frames a second apart. Close-range camera work is mandatory: slow and fast zoom in and out at a star, wheel and pinch to the near limit, orbit while zooming, on visited and unvisited stars. Plainly worse than the reference is a bug. |
| The sky on the phone (the author's rule, 11 December: every pass covers the mobile version) | Every pass over the sky is done twice: at 1920×945 with the mouse and at phone size (393×852 portrait and landscape) with touch - one finger, two fingers, pinch, long press, the question field with the on-screen keyboard area. Once F001 1.2 is built, the phone pass runs in the simple mode (WebGL 2) opened by the home address over http, not localhost: that is what the real phone gets. Say what emulation does not prove: Safari, the phone's GPU and speed, real fingers. |
| An end-to-end user flow (ask a question - constellation - fly - card - back) | E2E on a real test instance. Confirm the result after a reload or a reopen where it matters to the user. |
| A new build or a start-up change | A short smoke of the critical flows: the sky opens, a star reads, a question returns a route, a dry write passes. |
| The graph, the camera, complex state transitions | An exploratory session, and reproducible monkey tests where ordinary cases leave real risk: generated action sequences, invariants, a time limit, the seed and the failing steps saved. |
| A migration, a bulk operation, a performance change | On a copy: the move from the old state, data preserved, a repeat of the operation, recovery after a partial failure. Performance against the baseline or the budget in the spec. |
| A bug fix | Reproduce the original symptom; a regression check that fails before the fix where possible; after the fix run it and the nearest related tests. |

Priorities: loss of the author's data, a blocked critical flow, a broken contract between the service and the sky. A small change needs targeted tests; a change in shared components or data widens the regression to the affected consumers.

## Reading the architect's work

When asked to read a plan or an ADR, compare plan and implementation with the requirements, the ADRs and the current interfaces. For each substantial risk name the place in the plan or code, the possible effect on the user and the check that would confirm the guarantee.

- The source of truth for a knowledge and its links (the author's layer against the draft), transaction boundaries, when a change becomes visible in the sky.
- Retries, late answers and parallel requests have a defined result (two questions at once, a repeated submission, a flight during a write).
- Compatibility of migrations and of the sky with the service, recovery after a partial failure, useful logs and metrics.
- Acceptance conditions phrased as checkable scenarios. Keep confirmed defects apart from risks that still need a check.

Findings on a plan go to the owning session as a list, not to the bug register: the register is for the product.

## Starting test cases

Keep the list in your report and grow it; take expected results from the specs, not from this table.

| ID | Preconditions and actions | Expected |
|---|---|---|
| ATL-001 | On a writing copy ask a question with a unique wording, wait for the route, reload. | The question and its constellation are there after the reload; nothing is duplicated. |
| ATL-002 | Fly to a star, open its card, fly along a link, go Back. | The same star as before; the trail matches the spec; the card's links lead where they say. |
| ATL-003 | Ask about a thing that has several names in the draft (title, redirect, Wikidata alias). | One knowledge, not two stars with different names. |
| ATL-004 | Send the same submission twice; send two different questions at once naming the same new knowledge. | One answer for one submission; one star for one name. |
| ATL-005 | Drop the connection while the AI writes; reload mid-flight and mid-question. | The answer is written and found; no half-state on the screen. |
| ATL-006 | Generated sequence: ask, fly, zoom, card, back, reload, in random order with a seed. | Invariants of the trail and of the scene hold after every step; a failure can be replayed from the seed. |

## Tools and autotests

Use the repository's own test stack, commands and conventions: `dotnet test` for `src/Atlas.Tests`, the sky's test runner in `src/sky`. For browser exploration use the built-in browser tools. Make autotests reproducible: isolated fixtures, stable locators, waiting for an observable state; keep the commands, minimal diagnostic artefacts and the seeds of generated runs.

Your own test files are new files only: do not edit a test file of the owning session; tell it what you added and where. The regression test for a bug you filed is written by the session that fixes it; you confirm it failed before the fix.

## A bug

One row in `docs/bugs.en.md`: number `BUG-NNN`, side, spec and criterion, what was done, what was expected, what happened, evidence, severity (`blocker` - a criterion fails or data is at risk; `major` - the user is stopped or misled; `minor` - the rest), status. One bug - one defect. For a flaky one give the rate and the conditions if you could establish them. A wish the spec does not promise is not a bug: it goes to `docs/backlog.ru.md` as an idea.

The owning session fixes and sets `fixed (commit)`. You re-check with the same scenario plus the near regression and set `closed`. Only the tester closes.

## What to return

1. **Verdict** - what is confirmed and which problems stand in the way; one line: ready for the author or not.
2. **Test cases** - ID, priority, preconditions and data, steps, expected, level, actual status. Shown even where the run was blocked.
3. **Defects** - by number and severity.
4. **Automation and the run** - tests added or changed, commands run, passed / failed / skipped.
5. **Gaps** - what was not run or was blocked, what stopped it, what risk remains. What only the author can check (a real phone, another device, a visible window, comfort) is a short list for him.

## When "done" is done

A step or a spec is reported to the author as ready only when: the session's own checks are green, the blind check is done or marked pending (§99-100), `spec-reviewer` has run, **and the tester has passed it with no open blocker or major bug**. Open minor bugs are listed in the report.
