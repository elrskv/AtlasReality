# Handover — frontend session (sky), 20 December 2026

## Current task: F002 1.2 implementation

- Spec `docs/specs/frontend/F002-card.ru.md` 1.2 approved (§185), editorial 1.2.1 approved by management under §171. Pair: backend B004 1.0.1 (AI-proposed links), approved; **its service code does not exist yet**.
- Plan `docs/specs/frontend/F002-card/plan-1.2.ru.md` (architect, Fable), tasks `docs/specs/frontend/F002-card/tasks-1.2.ru.md` (T16–T32). T16 done (TD-62). T17 (model, ports, interim B004 types, tolerant decoders, client) done in 5f36ac9 (1406 tests); its GPT diff check findings, if any arrived after this handover, are in the newest `data/cross_check/*-diff.json`.
- **One deviation from the architect's plan (recorded in the plan):** no branch. Until T30 the knowledge decoder tolerates missing `linksWriting`/`confirmed`; a response without `linksWriting` means "service has no B004" (`linksAsk` false) and the ask-the-AI branch of «Связи» is hidden. T30 makes the decoder strict when B004's `openapi/v1.json` is in main.
- Next: T18 (split `cardWriting.ts`) → T19/T20/T21 (one implementer, all touch `cardWriting.ts`); in parallel after T17: T22 (show, pure part) and T23 (dev stub `/links`). Parallel groups are in the plan's «Порядок».
- Every finished task → QA session (AtlasReality-QA) by SendMessage: task number, pushed hash, criteria. Tell QA to send management only questions and «ready».

## Waiting on others

- Backend (AtlasReality-NET): message when B004 OpenAPI lands (T30); replay set `links` + README with numbers of R, R2–R5, S, J2 and four targets (T31). Confirmed by the backend: every 409 carries its code as the bare `type` value; at most one of `cardWriting`/`linksWriting` is true; R–R5/S will be reachable on fresh copies (seeded visit or route); J2 may be the existing `card-slow-2` star «Время» — its B004 plan says. GPT findings on its B004 plan (`data/cross_check/20261220-081959-plan.json`) were forwarded to it — two matter to the sky: seeded stars must be visible in the sky; `cardWriting` and `linksWriting` never both true.
- GPT has not checked F002 1.2.1, `plan-1.2.ru.md` and frontend standard 0.5.3 (caps); re-check after reset, max 3 per document per 24 h.

## Open debt and bugs on the frontend side

- **BUG-024** (route choice tie, `game/sky/routeChoice.ts`, strict `<` in the reduce; fix: prefer index = remembered step + 1, else nearest; failing test first) — goes with the next F001 version together with **TD-53** items (1)–(7) and TD-56 (management's decision: no debt row for it). The gate blocks src/sky edits for it until then.
- TD-57: three deliberate bypasses of `structure.ts` import rules — fix with the next edit of `structure.ts`.
- TD-62: F002 1.2 interim types and tolerant decoder until T30; over-300-line files (`main.ts`, `journey.ts`, `dev/stubCards.ts`, `dev/stubService.ts`) not grown.
- TD-10: older commits still get GPT re-checks a few per day.

## Servers and data

- `product` 5090 writes the author's layer: never start, stop or click it; `preview_start` only, and not for acceptance. `product-test-phone` also takes port 5090 (copy `atlas_test`, ForceDry) only for the author's iPhone runs, with the working product stopped — management arranges it.
- `data/sky-phone` is the built sky the phone service serves: never edit or rebuild it.
- Test servers on copies (5091–5097, 5173–5175, 5190–5193, `qa-*`) may run from the shell; whoever starts one stops it. Never use 5084 for QA.

## Non-obvious

- Hook `src_shell_guard` blocks any Bash/PowerShell command that names `src/` AND contains a writer (heredoc, `sed -i`, redirect, `.write(` …), even when the `src/` text is only in a doc string or a scratch path. Keep doc edits and `src/` commands in separate calls.
- spec_gate needs a `- **Статус:**` line starting «утверждена»/«реализована» in a frontend spec, or a TD row (side фронтенд, `§N` in «Основание», status «в работе…») opened on the author's word. Never add a § yourself.
- Checks from the repo root without `cd`: `npm --prefix src/sky run check` (typecheck ×2, lint, format, vitest with coverage, build).
- The GPT cross-check hook attributes a check to the session whose commit preceded it; forward a foreign document's findings to its owner instead of judging them.
- Messages to management: only questions for the author and «ready for approval/acceptance».
