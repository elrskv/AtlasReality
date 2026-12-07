# Probe 005 — the kind of a knowledge item from Wikidata

- **Date:** 7 December 2026
- **Status:** done, waiting for the author's decision
- **Question:** can the passport and the kind of a knowledge item (concept, person, place…) be obtained from Wikidata, how many concepts there are among our knowledge items, and how accurately they are separated out.
- **Russian:** [`005-knowledge-kind-from-wikidata.ru.md`](005-knowledge-kind-from-wikidata.ru.md). The author reads and approves the Russian version; this one mirrors it.

## What was done

Scripts: `prototype/tools/probe_kind/`. The data is outside the repository, in `C:\AtlasData\wd_probe\`.

1. From the Russian Wikipedia dump, 10,000 random knowledge items were taken out of 1,831,528 that have a Wikidata identifier (`sample.py`, the list is `sample.tsv`).
2. For each, the Russian title, description, synonyms and classes were requested from Wikidata (`fetch.py`). The author allowed the requests; nothing was downloaded.
3. For the classes, titles and superclasses were requested, eight waves upward (`fetch_classes.py`).
4. The kind is determined as follows: from the knowledge item's class we go up through superclasses to the nearest class that has a kind assigned by hand. There are 96 such "roots" (`classify.py`). A knowledge item with no class that is itself a class counts as a concept.

## What came out

### Passport

| What | Out of 10,000 |
|---|---|
| Found in Wikidata | 10,000 |
| Russian title | 9,920 |
| Russian description | 4,660 |
| Russian synonyms | 4,069 |
| Has a class | 9,652 |
| No class, but the item is itself a class | 211 |
| Neither | 137 |

### Composition

| Kind | Knowledge items | Share |
|---|---|---|
| person | 3,325 | 33% |
| place | 3,019 | 30% |
| work | 1,030 | 10% |
| organization | 625 | 6% |
| event | 543 | 5% |
| natural object | 492 | 5% |
| undetermined | 288 | 3% |
| concept | 271 | 3% |
| artifact | 256 | 3% |
| overview ("История Франции" (History of France), "2007 год в науке" (2007 in science), lists) | 151 | 2% |

The kind "overview" was added along the way: there are noticeably many such articles, and they are not concepts.

### Accuracy

Checked by the assistant by eye, 25 random knowledge items per kind and 60 for concepts and undetermined. The samples are small; this is an estimate, not a measurement.

| Kind | Correct |
|---|---|
| person, place, natural object | 25 of 25 |
| organization | 24 of 25 |
| work, overview | 23 of 25 |
| event | 21 of 25 |
| artifact | 20 of 25 |
| concept | about 40 of 60 |

- Overall across determined knowledge items it is about 96–97%. This rests on people and places: they are two thirds.
- **Concepts are separated out worst**, as the analysis predicted.
  - Awards, flags, titles and languages end up in "concept": "Орден Макариоса III" (Order of Makarios III), "Флаг Чечни" (Flag of Chechnya), "Барон Маршал" (Baron Marshal). These are named things, not concepts.
  - Real concepts go into other kinds: "Когнитивная этология" (Cognitive ethology) and "Модель Фулмера" (Fulmer model) into artifacts, "Репетиция" (Rehearsal) and "Лабиопластика" (Labiaplasty) into events.
  - Among the undetermined, more than half are concepts: "Линеаризация" (Linearization), "Гоа-транс" (Goa trance), "Четырнадцатигранник" (Tetradecahedron), "Рифмованная проза" (Rhymed prose).
- The reason is visible: in Wikidata a concept is often recorded as "a type of something" ("type of dance", "music genre", "type of coin") or with no class at all.

### How many concepts

An estimate: real concepts are about 5% — about 190 in "concept", about 190 in undetermined, and about 160 more scattered over other kinds. Across the whole database that is of the order of **90–100 thousand concepts out of 1.83 M**. The number is rough.

### Speed

- 200 requests of 50 knowledge items took 1,183 seconds: about 6 seconds per request, the service asked to wait 19 times.
- Classes: 172 requests, 1,002 seconds, several "too many requests" refusals with a 30-second pause.
- For all 1.83 M knowledge items the same way — about 60 hours. The analysis estimated 5–10 hours; the estimate was not confirmed.

## What is visible

- The passport from Wikidata can be had: almost everyone has a title. Half have no description — it will have to be taken from the first paragraph of the article or written by the AI.
- The kind for people, places, works, organizations and natural objects is determined reliably and cheaply.
- Concepts are few — about a twentieth of the database. The graph between them is an order of magnitude smaller than the whole database.
- A simple rule does not separate concepts accurately enough. Refinements are needed: a rule for "type of something", separate kinds for awards and symbols, a review of the undetermined.
- Requests to the service for a full load are too slow. A Wikidata dump or another service is needed — both need the author's permission.

## What the probe did not show

- Accuracy on a large sample and through the author's eyes.
- Whether the "type of something" rule helps and by how much.
- Whether the AI can sort the undetermined and disputed ones in batches (about 3–8% of the database).
- Speed via a dump.

## What goes into the model

- A knowledge item has one kind. The list of kinds: person, place, work, organization, event, natural object, artifact, concept, overview, undetermined.
- "Undetermined" is a legitimate state, not an error.
- The kind is stored together with how it was obtained: by class, by rule, from the AI.
