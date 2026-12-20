# B003 knowledge card: test cases

Tester's cases for spec B003 1.0.5 (branch `claude/card-backend-9ef10a`). **Written in blind mode (journal §159): nothing here has been run.**

## Setup

- Instances: `qa-write` 5190 (writes `atlas_qa`), `qa-replay` 5191 (cannot write). Deploy the branch commit; reset the database before a writing pass.
- AI: recorded answers from `src/Atlas.Tests/replay/`; star letters below are those of the B003 plan, names come from `replay/README.md`.
- Restart the writing instance before a pass: `answers` sequences count from service start.
- Database checks count rows of `atlas.generation` (by `purpose`), `description`, `link`, `claim`, `reconciliation` for the star, read only, on `atlas_qa`.
- Automated part: [b003-api.test.mjs](b003-api.test.mjs).

## Writing a card

| ID | Criterion | Setup, action | Expected |
|---|---|---|---|
| B-01 | 2 | Read-only instance, star without a card: `POST /api/knowledge/{id}/card` | 200; one paragraph, no `[[`; `verification=ai_created`, `check=none`, `dry=true`; 1–6 ways, each with `family`, `claim`, `status`; row counts unchanged |
| B-02 | 3 | Writing instance, `verify-slow` star (answer 60 s): `POST`, then `GET` | Same description, ways and claims; `check=pending`; one `card` generation; one current description; a reconciliation row per saved name |
| B-03 | 3 | `GET` of a star before any card | `cardWritingP50Seconds` present; 8 with fewer than five cards written |
| B-04 | 4 | `POST` twice for one star | Same card; no new `card` generation; second answer `dry=false` |
| B-05 | 5 | Two `POST` at once, slow star | One 200, one 409 `card-in-progress` with Russian `detail`; `GET` meanwhile `cardWriting=true`; one `card` generation |
| B-06 | 6 | `card-invented` star | A way to a new knowledge with a number; `GET` of it 200, `origin=ai` |
| B-07 | 10 | Unknown id | 404 `not-found`, nothing written |
| B-08 | 10 | `card-timeout` star (185 s) | 504 `ai-timeout` at about 180 s; no rows; a second `POST` is accepted (lock free) |
| B-09 | 10 | `card-broken` star | 502 `ai-bad-answer`; no rows |
| B-10 | 11 | `card-slow` star: abort the connection at 2 s | `GET` shows `cardWriting=true`, later the card |
| B-11 | UC-1 | Knowledge without an article | Card written by name; 4–6 ways, not limited to two own ones |
| B-12 | UC-1 | Merged knowledge id | Answer is about the target knowledge (`id` differs) |
| B-13 | step 5 | A card with more than six links, a link to the star itself, two links to one target | At most six ways; no self way; no duplicate target; no reconciliation row for a link cut beyond six |
| B-14 | step 7 | A target in the article's candidates / not in them | Origin `article` or `both` against `ai`, decided by the draft, not by the AI's word |
| B-15 | dry | `?dry=true` on the writing instance | 200, `dry=true`, `check=none`; no rows; a `GET` during the call shows `cardWriting=false`; a way to a rolled-back knowledge has `to=null` |
| B-16 | mentions | Any card | Each `description.substring(start, start+length)` is a whole word or phrase; sorted, no overlap; `to` resolves |

## Second pass

| ID | Criterion | Setup, action | Expected |
|---|---|---|---|
| B-20 | 7 | `verify-fixes` star, wait for `check=done` | `ai_verified`; new text; `corrections` not empty; dropped link absent from ways; old mentions lead to the same knowledges; old description kept, not current |
| B-21 | 7 | Restart after B-20 | Same `corrections` |
| B-22 | 7 | `verify-any` (empty answer) | `ai_verified`, text and links unchanged, `corrections=[]` |
| B-23 | 8 | `verify-broken` | `ai_created`, `check=failed`; only an attempt row with no answer |
| B-24 | 8 | `POST …/card/verification` on B-23, then again while it runs | 202, 202; one more `verify` generation, not two |
| B-25 | 8 | The same address: verified card; no card; unknown id; read-only instance; `?dry=true` | 200 and nothing; 404 `card-missing`; 404 `not-found`; 409 `verification-off`; 409 `verification-off` |
| B-26 | 8 | Cap exhausted, the same address | 409 `verification-cap`; nothing queued |
| B-27 | 9 | `DailyCap=2`, five service cards | Exactly two `verify` rows (also after a restart, also when stopped mid-call); three `check=deferred` |
| B-28 | 9 | Probe cards (no `product-` request version), restart | `check=none`, no `verify` rows until asked |
| B-29 | UC-3 | `verify-drop-all` | No ways; rule ways do not come back |

## «Ещё»

| ID | Criterion | Setup, action | Expected |
|---|---|---|---|
| B-30 | 12 | Card with six links: `POST …/card/more` | Two paragraphs, the first unchanged; at most two new ways, at most eight; `extended=true`; `check=pending` |
| B-31 | 12 | A second «ещё» | 200, same card, no new `card` generation |
| B-32 | 12 | `card-more-long` | Added paragraph cut at a sentence end, not longer than the first (characters without markup) |
| B-33 | 12 | Two «ещё» at once | One AI call; the other 409; after it 200 without AI |
| B-34 | 12 | Abort during «ещё» | `GET`: `cardWriting=true`, then `extended=true` |
| B-35 | 12 | Star without a card | 404 `card-missing` |
| B-36 | 8 | First check fails, «ещё», second check passes | The second check covers the whole card; only then `ai_verified` |
| B-37 | 8 | «Ещё» while a check runs | The old result is dropped; the new version is checked |
| B-38 | UC-5 | Link dropped by the check, then «ещё» naming it again | The dropped target does not return |

## Surface

| ID | Criterion | Expected |
|---|---|---|
| B-40 | 1 | `dotnet build`, `dotnet test`: no warnings; tests name `atlas_test` |
| B-41 | 14 | Swagger shows the three new addresses with descriptions, codes and examples; `.http` has the three requests |
| B-42 | changes to B001 | All B001 fields of `GET /api/knowledge/{id}` keep their names and meaning |

## Not checkable without the real AI or a long wait

Criterion 7 with the real AI (one run on `qa-ai`, spends the subscription, and it writes nothing, so it reaches no second pass), the start of a new day (needs the test clock: covered only by the branch's own tests).

## Run log 1

15 Dec 2026, QA at a4cf314 (branch claude/card-backend-9ef10a), fresh `atlas_qa`, `qa-write` 5190 and `qa-replay` 5191 (replay AI). Autotests: [b003-api.test.mjs](b003-api.test.mjs) (7 of 7 pass) and [b003-flow.test.mjs](b003-flow.test.mjs) (11 of 11 pass, with `QA_LONG=1`); case numbers are the table's.

| Cases | Result |
|---|---|
| B-01, B-04, B-05, B-07, B-30, B-31, B-35 | PASS: dry card written and nothing kept; a card written twice is the same card; two writes at once give one 200 and 409 `card-in-progress`; «ещё» once and a second «ещё» is the same card; «ещё» without a card 404 `card-missing` |
| B-02 | Partly: a written card is read back equal to the `POST` answer (ways by number); the 60 s `verify-slow` timing and the one-generation count were not checked |
| B-06, B-08, B-09, B-16 | PASS: invented name made a readable knowledge (origin `ai`); 504 `ai-timeout` at 180 s; 502 `ai-bad-answer` writes nothing (and the retry star gives a card the second time); mentions inside the text pointing at readable knowledge |
| B-20, B-23, B-24, B-25 (verified card, no card, read-only instance), B-29 | PASS: second pass applies the recorded edit, two corrections, one link withdrawn, `ai_verified`; failed second pass leaves the card as it was, re-check of it 202; re-check of a verified card 200 without a body; no card 404; read-only instance 409; `verify-drop-all` leaves no ways |
| B-15 (writing instance, `?dry=true`) | PASS for the answers: card and «ещё» dry 200, verification 409, card still null; row counts and the `cardWriting` view during the call were not checked |
| B-28 (one probe card) | PASS for Энтропия 6135: `check` none, `extended` false, `corrections` empty; no restart and no `verify`-row count |
| Not tested by QA | B-03, B-10, B-11, B-12, B-13, B-14, B-21 (restart), B-22, B-26 (the cap 409), B-27 (the cap count, restart, stop), B-32 to B-34, B-36 to B-42. The branch's own tests on `atlas_test` cover the cap, restart, day change and queue order (named by its author); QA did not run them |

Notes: the tests are order-dependent on one database: a star is used once (writing «ещё» onto Электричество made its second pass fail, as the recorded edit's text was gone: not a bug). A way's `kind` is the target knowledge's kind and may be null; the link kind is `label`.

## Run log 2

16 Dec 2026, QA at 32f63b4 (B003 merged into main, CardBoard rewritten as a state machine), fresh `atlas_qa`, `qa-write` 5190 and `qa-replay` 5191. [b003-api.test.mjs](b003-api.test.mjs) 7 of 7 and [b003-flow.test.mjs](b003-flow.test.mjs) 11 of 11 (with `QA_LONG=1`) pass; the Энтропия probe card still reads `check` none, `extended` false, no corrections. The cases not tested by QA in run 1 stay not tested.

## Run log 3

20 Dec 2026, QA at d9a2c94 (main; it carries the TD-45–51 fixes d8e0eb8…1272eff and the TD-22 fixes 0b82b6f, c22a7ec, 0ac7114), fresh `atlas_qa` (`Deploy-Qa.ps1 -ResetDatabase`), `qa-write` 5190, `qa-replay` 5191 and, for the cap and «ещё» cases, a third instance on 5193 over the same `atlas_qa` with `--Atlas:Verification:DailyCap=2` (qa-write stopped meanwhile so only one worker wrote). All stopped afterwards. Replay AI only; 5092 and 5090 not used.

| Area | Cases | Result |
|---|---|---|
| Autotests | [b003-api.test.mjs](b003-api.test.mjs) 7 of 7, [b003-flow.test.mjs](b003-flow.test.mjs) 11 of 11 (with `QA_LONG=1`) | PASS |
| Writing a card | B-01, B-02 (read back equal), B-04, B-05, B-06, B-07, B-08, B-09, B-16 (autotests) | PASS |
| «Ещё» | B-30, B-31, B-35 (autotests); B-32 Литература: the second paragraph is 240 characters against 357 in the first and ends at a full stop; B-33 a second «ещё» while the first runs: 409, a third after it 200 with no new `generation` row (one «ещё» row in all); B-34 client aborts at 2 s: `GET` shows `cardWriting=true`, then after the answer `extended=true` | PASS |
| Verification pass | B-20, B-23, B-24, B-25, B-29 (autotests); B-27 cap 2, five fresh cards: exactly two `verify` rows (stars 2261 and 10678), three `deferred`; the cap holds after a restart of the instance (two more cards stay `deferred`, no `verify` row); B-26 a manual re-check of a `deferred` card: 409, no row | PASS |
| Error bodies | unknown id 404 `not-found`, «ещё» and verification without a card 404 `card-missing`, bad path 404, all `application/problem+json` with Russian `detail`, also with `Accept: text/plain` and `text/html`; an unknown `charset` on a question 400 `invalid-input`; `utf-8` and none 200; a foreign `Origin` 403 `forbidden-origin` | PASS |
| Observation | B-03 `cardWritingP50Seconds` reads 0 once more than five cards exist on a copy whose replay answers are instant (it is a median of real durations; 8 with fewer than five is not re-checked) | not a bug here; the ring would close at once only on a copy with instant answers |

Still not tested by QA: B-10 (autotest-less abort during a write), B-11 to B-14, B-21 (restart after a verified card), B-22, B-36 to B-38, B-41, B-42 and the day-change of the cap (needs a clock the instance does not give). Result: no blocker, no major.
