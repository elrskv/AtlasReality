# Recorded AI answers (replay mode)

Answers the service gives in replay mode (`Atlas:Ai:Mode = replay`, `Atlas:Ai:ReplayDir`): instances `product-test` (5091) and
`product-test-write` (5093), and the tests of `Atlas.Tests`. Written for spec B003 (the card), its plan ("ИИ"), and for F002 and the
tester: one table, "file - star - branch".

## How a file is chosen

A file is `<purpose>*.json` (`card`, `verify`, `route`) with `{"key": "...", "text": ..., "delayMs": 0}`. `key` is the title of the
knowledge (for `route` the question); `"*"` answers any other. `"version": "card"` or `"more"` limits a file to one scenario of the
purpose `card`. `"answers": [...]` instead of `text` gives one answer to each call in turn, the last one repeating (counted since the
service started). `delayMs` is the pause before the answer; past `Atlas:Ai:TimeoutSeconds` (180 s) it is an `ai-timeout`.

The order of choice: the key and the scenario, the key alone, `"*"` and the scenario, `"*"` alone; within one step the first file by
name. In a recorded `verify` answer `"$1"`, `"$2"`... in the `id` of an item of `links` is the N-th live link of the star in the order
of the compass (family, then number); a `"$N"` anywhere else in the text stays as written.

## The card and "more" (`card-*`)

The stars are of the test copy `atlas_test`: each has an article and no card, so a branch is tried once per copy (a written card stays
on the star; on `product-test-write` the copy is `atlas_try`). The numbers are the knowledge numbers there; look a star up by its name
if the copy was rebuilt.

| File | Star (number) | Scenario | Branch |
|---|---|---|---|
| `card-any.json` | any star | card | a good card: two mentions, four links to known articles; 200, `check` pending |
| `card-slow.json` | Гравитация (4418) | card | 20 s before the answer, longer than the median: the "card is being written" state; at least four links |
| `card-slow-2.json` | Время (4201) | card | 20 s, a second slow star for two cards at once |
| `card-wait.json` | Луна (602134) | card | 60 s: a frame measured while the card is written; the sky reloaded and asking again |
| `card-timeout.json` | Вода (220) | card | 185 s: `ai-timeout` (504) at the 180th second |
| `card-broken.json` | Музыка (261) | card | words instead of the form: `ai-bad-answer` (502), no card, nothing stored |
| `card-retry.json` | Атом (310) | card | first call not in the form (502), the second a good card: the retry end to end |
| `card-invented.json` | Математика (645) | card | a link to a name that is not in the base ("Теория вложенных зеркал Старикова"): the knowledge is made by the AI (origin `ai`) |
| `card-checked.json` | Электричество (1093) | card | the card for `verify-fixes.json` (below) |
| `card-more-any.json` | any star | more | a paragraph and one link (to "Философия"): 200, the card extended, `extended` true |
| `card-more-long.json` | Литература (122) | more | a paragraph longer than the description: it is cut to fit |
| `card-more-slow.json` | Урбанизация (73) | more | 20 s before the answer (the card is from `card-any`) |
| `card-more-broken.json` | Большой Барьерный риф (44) | more | 20 s, then not in the form: `ai-bad-answer` (the sky reloaded while "more" is written, F002 criterion 11c) |

## Proposed links (`links-*`)

The purpose `links` (spec B004): the answer is `{"links": [{"to", "family", "kind", "claim", "status"}]}`. The stars are made by
`src\tools\Seed-Replay.ps1` from `links-stars.sql` (see below); their numbers are printed by the script and differ per copy (shown
here as "see Seed-Replay output"). A letter (R, S, T) is the plan's mark, never a title.

| File | Star (title; number) | Branch |
|---|---|---|
| `links-any.json` | any star | at once; three links: "Свет" (first), "Электромагнитное излучение", and a new name "Новое имя связей" |
| `links-slow.json` | R, "Эффект стеклянного маятника"; see Seed-Replay output | 20 s; four targets T1-T4 |
| `links-slow-2.json` | R2 "Парадокс двух библиотекарей"; see Seed-Replay output | 20 s; T1-T3 and its own new name T4 "Новое имя связей R2" |
| `links-slow-3.json` | R3 "Закон убывающего эха"; see Seed-Replay output | 20 s; T1-T3 and T4 "Новое имя связей R3" |
| `links-slow-4.json` | R4 "Гипотеза соляного компаса"; see Seed-Replay output | 20 s; T1-T3 and T4 "Новое имя связей R4" |
| `links-slow-5.json` | R5 "Принцип седьмого моста"; see Seed-Replay output | 20 s; T1-T3 and T4 "Новое имя связей R5" |
| `links-broken-then-ok.json` | S, "Теорема о забытом зонтике"; see Seed-Replay output | first call not in the form (502 `ai-bad-answer`), the second good with T1-T4 (T4 "Новое имя связей S") |
| `card-slow-3.json` | R3 | scenario card, 20 s; a description and four links `own` (R3 has no candidates) |
| `card-slow-4.json` | J2, "Ветер"; see Seed-Replay output (the knowledge with an article, found by its main title in the dumps) | scenario card, 20 s; four links, a second slow card like J |

R and R4 get their card from `card-any.json`.

Targets: T1 "Свет" (5376, from the dumps); T2 "Домашняя обсерватория автора" (origin `author`) and T3 "Метод обратной карты Ларионова"
(origin `ai`), both seeded, numbers in the Seed-Replay output. T4 has no number until the write creates it: the name is new and the
write itself makes the knowledge.

Seeding, on a copy only (`atlas_test`, `atlas_try`, `atlas_qa`; the script refuses a database without the copy mark): `New-Copy.ps1`
-> `migrate --database <name>` -> `Seed-Replay.ps1 -Database <name>` -> restart the instance (the counter of `answers` lives in the
process: without a restart S answers well at once). `Deploy-Qa.ps1` seeds `atlas_qa` itself. A second run changes nothing. Check
afterwards: `GET /api/sky` contains the numbers of R-R5, S and J2. Note: `POST /links` on a handed-over instance consumes the
answers (the counter and the written links), so a branch is tried once per copy and restart.

Numbers as seeded on 27 December 2026 (B004 T36, after release v0.1.5; a new `New-Copy.ps1` of the copy gives new ones, the
Seed-Replay output is the truth):

| Star | `atlas_test` (5091) | `atlas_try` (5093) |
|---|---|---|
| R "Эффект стеклянного маятника" | 2132587 | 2132587 |
| R2 "Парадокс двух библиотекарей" | 2132582 | 2132582 |
| R3 "Закон убывающего эха" | 2132583 | 2132583 |
| R4 "Гипотеза соляного компаса" | 2132580 | 2132580 |
| R5 "Принцип седьмого моста" | 2132581 | 2132581 |
| S "Теорема о забытом зонтике" | 2132586 | 2132586 |
| J2 "Ветер" | 5905 | 5905 |
| T1 "Свет" | 5376 | 5376 |
| T2 "Домашняя обсерватория автора" | 2132584 | 2132584 |
| T3 "Метод обратной карты Ларионова" | 2132585 | 2132585 |

## The second pass (`verify-*`)

The check runs in the background after a card is written, one at a time. These need a card on the star: the file name says which
`card-*` writes it, or any card on the star will do.

| File | Star (number) | Branch |
|---|---|---|
| `verify-any.json` | any star | `{"fixes":[],"links":[],"corrections":[]}`: everything is right, `check` done |
| `verify-fixes.json` | Электричество (1093), card from `card-checked.json` | one edit of the text ("в 1900 году" to "в 1752 году"), the link `$2` withdrawn, two corrections; `check` done |
| `verify-slow.json` | Вулкан (34911) | 60 s: the card is `pending` for a minute (criterion 3) |
| `verify-broken.json` | Звезда (600728) | an edit whose `find` is not in the text: `check` failed, the card as it was |
| `verify-queue-1.json`, `verify-queue-2.json` | Океан (288935), Земля (2009) | 120 s each: the second card waits about four minutes behind the first (the queue is one at a time) |
| `verify-drop-all.json` | Приливное замедление (2132571, a knowledge of the AI without an article) | withdraws every link (`$1`...`$4`): the card is left without ways |

## The question (`route-*`)

| File | Key | Branch |
|---|---|---|
| `route-any.json` | `*` | the answer about the tides with its route and three next questions |
| `route-broken.json` | "Вопрос, на который ИИ отвечает не по форме" | not in the form: `ai-bad-answer` |
| `route-invented.json` | "Вопрос с выдуманным знанием" | a route through a knowledge that the base does not have |
| `route-slow.json` | "Вопрос, на который ИИ отвечает долго" | 1.5 s before the answer |
