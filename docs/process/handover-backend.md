# Backend session handover (20 Dec 2026)

For the next backend session (AtlasReality-NET). Read CLAUDE.md first; this file only adds what is not there.

## Current task: B004 (AI-proposed links)

- Spec: `docs/specs/backend/B004-proposed-links.ru.md`, 1.0.1, approved (§185).
- Plan: `docs/specs/backend/B004-proposed-links/plan.ru.md`, revision 2 (2ef786c). The architect (Fable) wrote it. GPT has checked it twice; all 14 findings are applied and the verdicts recorded. Package П0 (read-only checks on `atlas_test`) is done and its results are in the plan.
- **Next steps:**
  1. `/spec-tasks`: `tasks.ru.md` next to the plan.
  2. Packages П1–П6 by Sonnet executors in worktrees, test-first, in the plan's order. Packages never run tests at the same time.
  3. П7 yourself: the migration on a restored copy first, then on the working database after a fresh author backup (db standard §8). Seed the copies. Update the registers. Run `spec-reviewer`. Hand over to QA.
- **Bundled work (management's decision):** TD-58, TD-59. TD-38 stays open; its deadline in the register becomes "next change of generation/link_kind".
- **The sky's side** (AtlasReality-FRONT, F002 1.2) waits for these pieces:
  - the B004 replay set: stars R, R2–R5, S, J2 and targets T1–T3, exactly as in the plan's «ИИ» section, with the README listing them by number;
  - the seeded visits that make those stars reachable on 5091 and 5093;
  - a message when the OpenAPI with `linksWriting`/`confirmed` is on main, so FRONT can make its decoder strict (their T30).
  The 409 code is the bare ProblemDetails `type`. At most one of `cardWriting` and `linksWriting` is ever true.
- **Waiting, not in work:** B001 1.5 (the route starts with the subject) is approved but deferred until after B004 and F002 1.2 (§185). Do not touch `Features/Questions/**` before then.

## Other open work on this side

- **TD-11:** the guard `MethodLengthTests` (allowlist only shrinks) and packages 1–3 are on main, with 19 exceptions left. Do the rest after B004 and B001 1.5. For the TD-11 work, `SubmissionBehavior.HandleAsync` and `QuestionAnswering.Attach` wait for the questions work.
- **TD-22:** the backend code is re-checked by GPT. Documents remain: ADR 0008/0009, plans B001 1.3 and B002, probe 026. Do about one package a day.
- **TD-62 (new):** the card write settles a lost COMMIT confirmation with one read, and commits without the deadline token. Fix it the way the B004 plan does it (steps 11 and the commit).
- **TD-60/61:** B004's debt; decide them with the next B003/B004 version.
- **Bugs:** none open on the backend (`docs/bugs.en.md`).
- B003 is accepted (`v0.1.4`). B002 stage 2 waits for F001 1.2.

## The running product

- **Release:** `product` on 5090 runs the frozen release v0.1.3 from `data/release/service`. Start it only via `preview_start product`, after an author backup and before/after firewall snapshots (`data\phone\rules-*.txt`).
- **The rule:** never restart or stop it without the product-owner session. It stays on v0.1.3 until B004 and F002 1.2 are accepted.

## Non-obvious

- **Reporting to management:** send only author questions and «ready for approval/acceptance». Pass the same rule to QA in every hand-over.
- **GPT findings land in the wrong session:** the shared checkout means the Stop hook may hand your check to the session that committed just before you. Peers forward them; record the verdict yourself.
- **The seed mark:** `atlas_seed` now carries the exact seed mark. `src/tools/New-Copy.ps1` and `Deploy-Qa.ps1` refuse unmarked databases (81bb129/4c4ce60).
- **Seeding test stars:**
  - the reconciler finds a knowledge only through `atlas.name` or `draft.name` (by `norm`), so a seeded knowledge needs an `atlas.name` row with `norm = atlas.norm(name)`;
  - never use bare letters as titles: «R», «S» and «T2» are real Wikipedia knowledges.
- **Running the suite:** `dotnet test --solution src/Atlas.slnx --no-build --artifacts-path data/build-net`. Retry on «Another test run». The summary is in Russian («итог/сбой»). After each build, restore `src/Atlas.Api/openapi/v1.json` with `git checkout --` (line endings only). Agents use their own `--artifacts-path data\build-XXX` and a `data` junction in their worktree.
- **Agent worktrees** under `.claude/worktrees/` from today are merged and can be cleaned.
