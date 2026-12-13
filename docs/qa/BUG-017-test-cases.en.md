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
