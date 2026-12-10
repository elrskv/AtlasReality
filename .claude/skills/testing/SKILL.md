---
name: testing
description: How the tester role works in Atlas of Knowledge - acceptance testing of what the backend and frontend sessions call done, as a user would, before the author sees it. Use in the tester session, when spawning the `tester` agent, when a session reports a step or a spec as done, and when filing or closing a bug in docs/bugs.ru.md.
---

# Testing

The author's decision: discussion log §119 — roles are split, the tester is a role of its own. Rules below are the assistant's choice; the author may cancel them. The process document is `docs/process/roles.ru.md`.

## What the tester is for

Developer sessions prove their code with tests and reviews. Nobody looked at the result as a user: on 10 December the author himself found that the sky looked worse than probe 021, that the prototype did not open and that the firewall had closed the phone. The tester exists so that "done" reaches the author only after someone has used the thing.

## Rules

- **Test the spec, not the code.** The source is the approved spec and its acceptance criteria (`docs/specs/backend/`, `docs/specs/frontend/`). Tests of the session that wrote the code are not evidence for you.
- **Never fix.** No edits under `src/`, no edits of specs, plans or standards. You write only `docs/bugs.ru.md` and your report. A fix is the owning session's work.
- **Never write to the author's data.** Use only: `product-test` (5091, replay AI), `product-test-ai` (5092, real AI, costs subscription — only when the criterion needs a real answer), `product-test-write` (5093, its own copy `atlas_try`), `sky` (5174), `sky-ai` (5175), `sky-stub` (5173). Not `product` (5090), not the working database, not the prototype without `?dry`.
- **No firewall, no services, no packages, no git push of anything but the bug register.**
- **Models.** The tester runs on Sonnet. Judging a picture against a reference or a dispute with the owning session — an agent with `model: "opus"`. No blind checks here: that is GPT's (skill `cross-check`).

## A pass

1. Read the spec, the criteria, the tasks marked done and "what turned up" in the task list.
2. Start the instances with `preview_start` by name. Build first if the config says `--no-build`.
3. Walk each criterion as a user. Evidence: a screenshot, a response body, a console or server log line.
4. Go past the criteria — at least: empty and over-long input, double click, back and reload mid-action, a narrow viewport (`resize_window` mobile), a dropped answer, the console for errors.
5. The sky: shots at 1920×945 from the same view as the references in `docs/probes/img/` (probe 021, probe 025); motion — three or four frames a second apart. Plainly worse than the reference is a bug.
6. Say what you could not check and why: a real phone, the firewall from another device, a visible window, WebGPU on iOS. Those go to the author as a short list.
7. File bugs, report to the owning session and to the product-owner session.

## A bug

One row in `docs/bugs.ru.md`: number `BUG-NNN`, side, spec and criterion, what was done, what was expected, what happened, evidence, severity (`blocker` — a criterion fails or data is at risk; `major` — the user is stopped or misled; `minor` — the rest), status. One bug — one defect. A wish that the spec does not promise is not a bug: it goes to `docs/backlog.ru.md` as an idea.

The owning session fixes, adds a test that failed before the fix, and sets `fixed (commit)`. The tester re-checks and sets `closed`. Only the tester closes.

## When "done" is done

A step or a spec is reported to the author as ready only when: the session's own checks are green, the blind check is done or marked pending (§99–100), `spec-reviewer` has run, **and the tester has passed it with no open blocker or major bug**. Open minor bugs are listed in the report.
