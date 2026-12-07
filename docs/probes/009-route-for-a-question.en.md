# Probe 009 — a route for a question on the real database

- **Date:** 7 December 2026
- **Status:** done. The author read three of the six questions blind and found the routes of both methods good (discussion 2, §36), then approved the proposal: the AI writes the route itself, then reconciliation (§37)
- **Question:** how to build a route for the author's question — the AI from memory with reconciliation, or the AI choosing from what the database found; whether graph search is needed for the route.
- **Russian:** [`009-route-for-a-question.ru.md`](009-route-for-a-question.ru.md). The author reads and approves the Russian version; this one mirrors it.

The full routes, for reading, are in [`009-routes-appendix.ru.md`](009-routes-appendix.ru.md). The author's judgement matters more here than the counters: the counters say whether a knowledge is in the database, but not whether a route is good.

## Short answer

- **Both methods give coherent routes.** In both cases two thirds of neighbouring steps are joined by a direct link in the database.
- **From memory, the AI loses steps:** 4 of 36 titles did not become knowledge items of the database. From the neighbourhood, all 42 are in place.
- **The database narrows the answer.** The neighbourhood does not contain general concepts ("Свет" (Light), "Звук" (Sound), "Цена" (Price)), and where Wikipedia has no article on the topic, the route veers off to the side.
- The assistant's proposal: **a route from memory, then reconciliation** — the same order as approved for links. Graph search is not needed for the route.

## What was done

Script: `prototype/tools/probe_route/route.py`. The queries and the AI's answers are in `data\probe_route\`, outside git; the reconciliation is in `result.json` next to the script. The database is the PostgreSQL from probe 008.

Six questions: the sky, the far side of the Moon, the devaluation of money, the fall of Rome, a vaccine, the minor key in music.

**Method 1 — from memory.** Sonnet receives the questions and writes an answer in 2–3 sentences and a route of 4–7 knowledge items. Then each title is looked up in the database.

**Method 2 — from the neighbourhood.** Three steps:

1. Sonnet names 2–3 anchor knowledge items per question.
2. The database collects the neighbourhood: what the anchor knowledge items link to, and which knowledge items link to them from their lead section. The 40 best are taken: first those that are near several anchors, then by link place and reader transitions. Articles with 20 thousand incoming links or more are dropped.
3. Sonnet writes the answer and the route, choosing from the list. Its own knowledge — no more than one, with a mark.

There is no `claude` command on the second PC: the queries were run by three Sonnet assistants inside the session, six questions in one query each.

## What came out

### Reconciliation with the database

| | From memory | From the neighbourhood |
|---|---|---|
| Steps in six routes | 36 | 42 |
| Found by title | 26 | 42 |
| Found by synonym | 6 | 0 |
| Title leads to several articles | 1 | 0 |
| Not in the database | 3 | 0 |
| Pairs of neighbouring steps | 30 | 36 |
| Joined by a direct link | 19 (63%) | 24 (67%) |
| No direct link, common neighbours exist | 3 | 10 |
| No connection, or a step not found | 8 | 2 |
| Hub articles in the route | 0 | 0 |

- **Not found from memory:** "Вращение Луны" (Rotation of the Moon), "Приливное замедление" (Tidal deceleration), "Восприятие музыки" (Music perception) — no such articles exist; "Терция" (Third) is a disambiguation page. All four are meaningful route steps. By the decision of §28, the first three are created as knowledge "outside the registry".
- In the question about the Moon, from memory, two of the six steps turned out to have no knowledge in the database.
- **From the neighbourhood, the AI never went outside the list** and never added its own, although it could.
- The route from the neighbourhood always took all seven steps; from memory, from five to seven.

### What was missing from the neighbourhood

Of the 32 knowledge items that the AI named from memory and that are in the database, 23 got into the neighbourhood of 40.

| Question | Got in | Did not get in |
|---|---|---|
| Sky | 2 of 5 | "Свет" (Light), "Спектр" (Spectrum), "Закат" (Sunset) |
| Moon | 4 of 4 | — |
| Money | 3 of 6 | "Цена" (Price), "Центральный банк" (Central bank), "Процентная ставка" (Interest rate) |
| Rome | 7 of 7 | — |
| Vaccine | 5 of 6 | "Лимфоциты" (Lymphocytes) |
| Minor | 2 of 4 | "Звук" (Sound), "Интервал (музыка)" (Interval (music)) |

- The general concepts with which the AI starts its explanation, and the neighbouring topics with which it ends it, do not get in.
- The neighbourhood contains noise: "Кордовая пилотажная модель" (Control line model aircraft) and "KELT-9" next to the Moon, "Монеты венгерского форинта" (Hungarian forint coins) next to inflation. The AI did not choose it.

### Where the database led the answer to the side

The question "Почему музыка в миноре кажется грустной?" (Why does music in a minor key seem sad?). The anchor knowledge "Психология музыки" (Psychology of music) was not found in the database. The neighbourhood gathered around "Минор" (Minor) and "Лад" (Mode): tonic, triad, scale. The route built from it explains what the minor key is, not why it seems sad. From memory, the AI ended the route with "Восприятие музыки" (Music perception) — this knowledge is not in the database, but it is the one that answers the question.

### Time

| Step | Time |
|---|---|
| Routes from memory, six questions in one query | 22 s |
| Anchor knowledge, six questions in one query | 5 s |
| Neighbourhood from the database, one question | 0.4 to 4.3 s |
| Routes from the neighbourhood, six questions in one query | 23 s |
| Reconciliation of the route with the database | fractions of a second |

Method 2 is two AI queries instead of one, and a database query between them. The neighbourhood query was not optimised.

## What follows

The assistant's hypotheses:

- **A route from memory, then reconciliation.** The same order as approved for links (§27): the AI writes, the database checks. One AI query instead of two, and the question is not tied to what Wikipedia has.
- **A step that is not in the database is not thrown out**, it is created as knowledge "outside the registry" (§28). In the probe that is 3 steps of 36.
- **A step with an ambiguous title** needs a choice among the variants of the disambiguation page: either by a second short AI query, or by the links of the neighbouring route steps. Not checked.
- **Graph search is not needed to build the route.** The database is needed afterwards: to check the titles and show which steps are joined by links.
- The neighbourhood from the database remains a fallback — for entering a knowledge it is already approved (§27), for a question it loses.

## What the probe did not show

- **The author read three questions of six, blind** (after the probe, §36): the routes of both methods are good, neither is better to read. The other three questions were not read.
- **Six questions, one run.** The shares come from six questions, they are not statistics.
- All six questions are "school-level", with a known answer. A question at the junction of distant areas, or about something little known, was not checked.
- The questions went in batches of six in one query; the time of a single question was not measured separately. The time of an assistant inside the session is not the time of the `claude` command.
- Nobody checked the correctness of the answers and steps.
- The neighbourhood was collected by one rule of the assistant. Another rule (two steps, no dropping of hubs, more than 40) could have given a different result.
- Follow-up questions after the answer — part of entering from a question — were not included in the probe.
