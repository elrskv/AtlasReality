# BUG-017: a dry page draws no constellation for the answer

F001 criterion 11. **Written in blind mode (journal §159): not run.** Browser repro and regression: [bug017-dry-constellation.mjs](bug017-dry-constellation.mjs).

## Setup

A database without the replay route's stars (reset `atlas_qa`; replay gives every question the same route). Instance `qa-replay` or a writing one opened with `?dry`.

| ID | Action | Expected |
|---|---|---|
| D-01 | `?dry`: ask a question | Answer window marked «пробный прогон — ответ не сохранён»; a star for each knowledge of the answer is in the sky, with the route's rays; the first is framed |
| D-02 | Close the window, tap or click a new star's name | The traveller flies there |
| D-03 | Stand at a new star: open its window, look at its ways | Nothing errors; ways as the service gives them (a knowledge rolled back by the dry run answers 404 `not-found`: the text is shown as is, clarification 24) |
| D-04 | «← Назад» after D-02 | Returns; no lost route |
| D-05 | Ask a second question on the same page | The second constellation appears; stars already there are not doubled |
| D-06 | Reload | The dry constellation is gone; nothing new in `GET /api/sky`; row counts unchanged |
| D-07 | Every writing call in the network log | Carries `dry=true` |
| D-08 | The same flow without `?dry` on the writing instance | Unchanged: constellation drawn from the fresh sky, no doubles |
| D-09 | An answer whose stars are partly in the sky already | Existing stars keep their places; only new ones are added |
| D-10 | Read-only instance without `?dry` (the phone case without the flag) | The answer's constellation is drawn too; the mark follows F001 criterion 11 |
| D-11 | Phone mode, `?tier=simple` | D-01 and D-02 hold |

## The fix (92de9b4) and what came with it

From the frontend's hand-over. Run when rendering is allowed, on a deploy at 92de9b4 or later.

| ID | Action | Expected |
|---|---|---|
| D-12 | ForceDry instance, `?dry`: ask an own question | A new constellation appears and the camera frames it |
| D-13 | Ask a next question from that answer | A second constellation; the first stays |
| D-14 | Reload | Both gone (nothing was saved) |
| D-15 | Writing instance, no `?dry`: ask a question | Drawn from `/api/sky` as before; no duplicate constellation |
| D-16 | A dry answer whose step was found in the database but is not on the sky | Drawn with its kind and area (read by `GET /api/knowledge/{id}`) |
| D-17 | A dry answer with a step created by it (that read is 404) | A plain star with the name from the answer; no error shown |
| D-18 | `?dry`: send a question, cut the connection, open the same tab without `?dry` | The dry pending send is not resent; the writing instance gets no `POST` |
| D-19 | `?dry`: next question of a dry answer fails, reload, «Повторить» | Goes as a question of its own; no 404 |
| D-20 | Cut the connection after sending and leave it off past 200 s | The search stops at its 200 s window, then «Повторить» |

## The follow-up (034547b)

From the frontend's hand-over; criteria 11 and 3. Run on 034547b or later. It replaces D-03 and D-17: a created star opens by its name, with no ways and no notice. D-21 needs the real AI (`qa-ai`) or the stub.

| ID | Action | Expected |
|---|---|---|
| D-21 | Dry answer that creates a knowledge: fly to that star (`GET /api/knowledge/{id}` is 404) | Opens by its name; no ways, no flight-refused notice; no `POST /api/trail/flights` for it |
| D-22 | «Назад» from that star | Back to the star you came from; no `POST /api/trail/back` |
| D-23 | Two dry answers whose question ids repeat | Both constellations stay |
| D-24 | «Следующий вопрос» of a dry answer, then of a kept one | Dry: `POST /api/questions` with the suggestion's text. Kept: `POST /api/questions/{id}/next/{n}`; its 404 is shown as is, no fallback |
| D-25 | A pending send left by a build before 034547b, then reload | Superseded by D-30 |
| D-26 | Stub: resend while the send is being answered, same `Idempotency-Key`, same text with extra spaces | 409, not 422 |

## The next findings (1dc2f8f)

From the frontend's hand-over. Run on 1dc2f8f or later. D-21 needs the real AI (`qa-ai`): the stub's universe names no created knowledge either.

| ID | Action | Expected |
|---|---|---|
| D-27 | Dry run, trail A (known) → P (created, page-only) → B (known); at B read «Пришли из», then «Назад» twice | It names P; first «Назад» goes to P with one `POST /api/trail/back`; the second goes to A with no call |
| D-28 | At P with the connection down, «Назад»; then restore it and press again | Fails and stays at P; then goes to A |
| D-29 | `GET /api/sky` fails after a dry answer, then «Следующий вопрос» | The sky is read again first, then the question goes as own text; while the sky still fails nothing is sent and the error shows over the answer |
| D-30 | A pending note under `atlas.pending-question` or `atlas.pending-question.dry` (matching the page's mode), then reload | Looked up by its number; «Повторить» is never offered |
| D-31 | Stub: resend differing only by zero-width characters or Unicode normalisation; then two texts sharing their first 1000 characters | 409; then 422 |

## The rewritten page-only trail (d651571)

From the frontend's hand-over, on top of D-27 and D-28. Run on d651571 or later. A, B, C, X are known stars, P is created by a dry answer.

| ID | Action | Expected |
|---|---|---|
| D-32 | Trail X → A → P → A, then «Назад» three times | P, A, X; the service's trail ends at [X] |
| D-33 | Trail A → P → B → C → B, then «Назад» to the start | C, B, P, A |
| D-34 | «Назад» from B succeeds on the service but its answer is lost; press «Назад» again | P; no second `POST /api/trail/back`; the page reads `GET /api/trail` first |

## f6e43ec

From the frontend's hand-over. The whole list runs on f6e43ec or later.

| ID | Action | Expected |
|---|---|---|
| D-35 | Fly to an old merged id of the star the service stands at | Nothing is added to the trail |
| D-36 | «Назад» from the service's only star | Returns to the page's star before it |
| D-37 | «Назад» or a flight answered 5xx, or its answer lost | Settled by `GET /api/trail` before the next write |
| D-38 | A flight that never reached the service | Leaves the trail |

## 5908196: no trail calls past an unkept star

From the frontend's hand-over. From the first flight to an unkept star until «Назад» comes back past it, the sky sends no `POST /api/trail/flights` and no `POST /api/trail/back`. These cases replace D-27, D-28, D-32, D-33, D-34 and D-37. Run on 5908196 or later. P is the unkept star.

| ID | Action | Expected |
|---|---|---|
| D-39 | Trail X → A → P → B → C, then «Назад» four times | B, P, A with no trail calls; then X with one `POST /api/trail/back` |
| D-40 | Trail A → P → A, then «Назад» twice | P, then A |
| D-41 | Flights inside the stretch, network log | Only `GET /api/knowledge/{id}` |
| D-42 | Reload inside the stretch | Returns to the star before it (by design) |
| D-43 | Flight to an unkept star whose knowledge read failed offline | Still lands; the flight's own 404 marks it |

## After 5908196 (F001 1.2, not in the T36 phone build)

- D-01: the «пробный прогон — ответ не сохранён» line under «создано ИИ» exists only from 9b975e8. On 5908196 its absence is known.
- 1e43d0a, 185865f, fe12a8f and 3a867c8 change the trail's edge cases (lost writes, a first visit flashing past a page star, «Назад» at a first page star with nothing behind). Before running D-39 to D-43 on a build that holds them, rewrite those cases from `journeyPageTrail*.test.ts`.

| ID | Action | Expected |
|---|---|---|
| D-44 | Criterion 11 on a writing instance (`qa-write`, build with 9b975e8 or later): open `?dry`, ask a question, fly to a new star | The answer window shows «пробный прогон — ответ не сохранён»; every `POST` carries `dry=true`; row counts of the instance's database are the same before and after |

## Run log

15 Dec 2026, QA at 706bdc9 (main), `qa-replay` 5191, headless Chrome, fresh `atlas_qa`.

| Case | Result |
|---|---|
| D-01, D-12 | PASS: «пробный прогон» in the answer window, route links grow 35 → 39 (framing not judged) |
| D-05, D-13 | Not distinguishable: replay gives every question the same route, so the second answer adds no links (39 → 39, nothing doubled) |
| D-06, D-14 | PASS: after reload the links are back to the baseline; `GET /api/sky` unchanged |
| D-07 | PASS: both `POST /api/questions` carry `dry=true`; no `POST /api/trail/*` |
| D-02..D-04, D-09..D-11, D-15..D-44 | Not run: flights and trail cases need a star's screen position, which the debug hooks do not give; D-21 and D-39..D-43 also need the real AI |

Run 2, 15 Dec, QA at 33cf3cd (`atlasStarAt` hook), `qa-replay` and `qa-ai`:

| Case | Result |
|---|---|
| D-02, D-04, D-15 | PASS: flights to the answer's stars by click; each `POST /api/trail/flights?dry=true`; «Назад» each `POST /api/trail/back?dry=true`; the trail follows |
| D-21, D-22 (partly) | PASS: a created star (its read 404) opens by its name; no trail POST; the next star by its name in the window and «Назад» back to it use GET only |
| D-27, D-32 to D-34, D-39, D-40 | Partly: a walk over one created star seen, calls counted; the longer sequences with several known stars around it are not run |
| D-18, D-19, D-28 to D-31, D-34 to D-38, D-41 to D-43 | Not run (offline, pending notes, stub); the frontend's unit tests only |
