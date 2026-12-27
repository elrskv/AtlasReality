# Backend session handover (20 Dec 2026)

For the next backend session (AtlasReality-NET). Read CLAUDE.md first; this file only adds what is not there.

## Current task: B004 released as v0.1.5 with F002 1.2 (§191, 27 Dec); next B004 1.1 (§190)

- **Documents:** the spec is `docs/specs/backend/B004-proposed-links.ru.md` 1.0.1, the plan is revision 2, and the tasks are in `tasks.ru.md`. T01–T33 and T37–T40 are done; findings are in its «Что всплыло» section.
- **Code:** on main up to 347a39f. The full suite is green on a seeded `atlas_test` (1455 tests).
- **QA:** B004 went to AtlasReality-QA at 347a39f on 20 Dec. QA deploys with `Deploy-Qa.ps1`, which migrates and seeds `atlas_qa`. Bugs come back to this session; QA tells the PO only "no open blocker/major".
- **Released** (27 Dec, §191): atlas_probe migrated to LinksPurpose (backups 20261227-2200 before, -2202 after, both verified; content equal); service v0.1.5 (87787c0) in `data/release/service`, fallback `service-v0.1.3`; tag v0.1.5. Copies atlas_seed, atlas_test, atlas_try refreshed and seeded (numbers in the replay README); atlas_qa is left to QA (Deploy-Qa). T35а — the PO checks 5090.
- **After the release: B004 1.1** (§190, 5589e9c; «такое можно приписать по сути к любой теме» / «да, давай»): links must not lead to too-general topics («История», «Наука», «Человек», «Физика»…) unless the star itself is about them. Draft the spec only after the release: a ban in the links and card prompts plus a database-side cut (e.g. by in-degree). The threshold and scope are this session's choice, recorded as the author's to cancel. It does not hold the release.
  1. The PO stops 5090.
  2. A fresh `backup.ps1 -Scope author`, checked with `verify.ps1`.
  3. `Compare-Content -Database atlas_probe -Phase before`.
  4. `migrate --database atlas_probe`, then `--compare`.
  5. `Compare-Content` after, and a new backup, verified.
  6. T36: refresh the copies — `atlas_seed`; `atlas_test` and `atlas_try` with `Seed-Replay.ps1`; `atlas_qa` through `Deploy-Qa.ps1`, telling QA first. Put the new star numbers in the replay README and send them to FRONT.

  The rehearsal (T33) passed on the backup of 20 Dec, 13:57. It does not replace the fresh backup.
- **GPT re-check done** (21 Dec): the five B004 commits and the tasks document are checked, verdicts recorded, findings fixed. The release now has T35а: the PO starts the release build on 5090. T32 and T36 are this session's own work, not an executor's, because `New-Copy.ps1` reads `atlas_probe`.
- **FRONT** has the OpenAPI, the replay set and the star numbers of `atlas_test` and `atlas_try` (replay README, section "Proposed links"). Each links POST on a copy uses up the recorded answer and writes links, so reseed to repeat.
- The 409 code is the bare ProblemDetails `type`. At most one of `cardWriting` and `linksWriting` is ever true.
- **Waiting, not in work:** B001 1.5 (the route starts with the subject) is approved but deferred until after B004 and F002 1.2 (§185). Do not touch `Features/Questions/**` before then.

## Other open work on this side

- **TD-11:** the guard `MethodLengthTests` (allowlist only shrinks) and packages 1–3 are on main, with 19 exceptions left. Do the rest after B004 and B001 1.5. For the TD-11 work, `SubmissionBehavior.HandleAsync` and `QuestionAnswering.Attach` wait for the questions work.
- **TD-22:** the backend code is re-checked by GPT. Documents remain: ADR 0008/0009, plans B001 1.3 and B002, probe 026. Do about one package a day.
- **TD-62 (new):** the card write settles a lost COMMIT confirmation with one read, and commits without the deadline token. Fix it the way the B004 plan does it (steps 11 and the commit).
- **TD-60/61:** B004's debt; decide them with the next B003/B004 version.
- **Bugs:** none open on the backend (`docs/bugs.en.md`).
- B003 is accepted (`v0.1.4`). B002 stage 2 waits for F001 1.2.

## The running product

- **Release:** `product` on 5090 runs the frozen release v0.1.5 (B004 + F002 1.2) from `data/release/service`. Start it only via `preview_start product`, after an author backup and before/after firewall snapshots (`data\phone\rules-*.txt`).
- **The rule:** never restart or stop it without the product-owner session. It moves forward only when a spec is accepted.

## Non-obvious

- **Reporting to management:** send only author questions and «ready for approval/acceptance». Pass the same rule to QA in every hand-over.
- **GPT findings land in the wrong session:** the shared checkout means the Stop hook may hand your check to the session that committed just before you. Peers forward them; record the verdict yourself.
- **The seed mark:** `atlas_seed` now carries the exact seed mark. `src/tools/New-Copy.ps1` and `Deploy-Qa.ps1` refuse unmarked databases (81bb129/4c4ce60).
- **Seeding test stars:**
  - the reconciler finds a knowledge only through `atlas.name` or `draft.name` (by `norm`), so a seeded knowledge needs an `atlas.name` row with `norm = atlas.norm(name)`;
  - never use bare letters as titles: «R», «S» and «T2» are real Wikipedia knowledges.
- **Running the suite:** `dotnet test --solution src/Atlas.slnx --no-build --artifacts-path data/build-net`. Retry on «Another test run». The summary is in Russian («итог/сбой»). After each build, restore `src/Atlas.Api/openapi/v1.json` with `git checkout --` (line endings only). Agents use their own `--artifacts-path data\build-XXX` and a `data` junction in their worktree.
- **Agent worktrees** under `.claude/worktrees/` from today are merged and can be cleaned.
