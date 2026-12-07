# Probe 010 — the table schema in the database

- **Date:** 8 December 2026
- **Status:** done
- **Question:** does the schema from proposal 02 work: can entering a knowledge and a question with its route be written into it, and does the author's layer survive a reload of the draft.
- **Russian:** [`010-schema-in-database.ru.md`](010-schema-in-database.ru.md). The author reads and approves the Russian version; this one mirrors it.

The proposal is [`../concept/model-02-table-schema.en.md`](../concept/model-02-table-schema.en.md). The probe checks only that the schema can be filled and read. Whether it suits the application will be shown by the application code.

## Short answer

- **The schema works on the data of probes 007 and 009.** Everything the AI wrote in those probes went into the tables without loss.
- **A reload of the draft does not touch the author's layer.** Knowledge ids do not change, even when an article is renamed or gone.
- **A reload takes about two minutes.** The database is 6.3 GB.

## What was done

Scripts: `prototype/tools/probe_schema/`. The output of the checks is in the `out/` folder next to them. The database is PostgreSQL 18.7 in Docker, the same as in probe 008; the one-off tables of probe 008 were wiped.

1. `schema.sql` created 13 tables of the author's layer and 3 tables of the draft.
2. `reload.sql` loaded the draft from the files of probe 008.
3. `fill.py` and `probe_functions.sql` put the results of the probes into the author's layer: ten knowledge rows from probe 007 (the mixed method) and six questions from probe 009 (routes written by the AI without the database). Name reconciliation ran again, this time on the new schema.
4. `reload.sql` was run two more times: with an imitation of a different dump, and back. Before and after, compared with a snapshot of the knowledge registry.

## What came out

### Filling

| What | How many |
|---|---|
| AI calls | 16 |
| Descriptions | 10 |
| Links | 76 |
| Link kinds | 73 |
| Claims | 76 |
| Reconciliation rows | 131 |
| Questions | 6 |
| Route steps | 36 |
| Knowledge created by the AI | 3 |
| Trail rows | 5 |

- Reconciliation gave the same outcomes as in probes 007 and 009: in the routes, 26 found, 6 by synonym, 3 created, 1 ambiguous.
- The knowledge rows created: "Вращение Луны" (Rotation of the Moon), "Приливное замедление" (Tidal deceleration), "Восприятие музыки" (Music perception). After that they are found by title on a par with the knowledge from Wikipedia.
- "Терция" (Third) stayed a step with no knowledge: its reconciliation row is waiting for a choice.
- Of the 76 links, 73 come from the article's links, 3 were added by the AI.
- The trail is written for one question — as if the author had walked the route. This is a depiction, the author did not walk it.

### Reading

| Query | Time |
|---|---|
| Find a knowledge by title in both layers | 0.2–0.3 ms |
| The current description of a knowledge | 0.2 ms |
| Links of a knowledge with family, kind and claim | 0.7 ms |
| Candidates of a knowledge that the AI did not choose | 0.3 ms |
| The route of a question | 0.9 ms |

### A reload with a live author's layer

An imitation of a different dump: every two-thousandth article is gone, every two-thousandth is renamed. Separately: "Второе начало термодинамики" (Second law of thermodynamics) is gone, "Энтропия" (Entropy) is renamed — the author's layer points to both.

| Check | After the imitation | After the return |
|---|---|---|
| Knowledge rows in the registry | 2,132,572 | 2,132,572 |
| A knowledge vanished from the registry | 0 | 0 |
| A knowledge id went to a different article | 0 | 0 |
| Title changed | 1,068 | 0 |
| Marked as gone | 1,068 | 0 |
| Knowledge created by the AI | 3 | 3 |
| Rows in the author's layer | unchanged | unchanged |

- The renamed "Энтропия" kept its id, its description and eight links.
- The link "Энтропия → Второе начало термодинамики" stayed; the knowledge got a gone date, it is not in the draft.
- The reload took 112 seconds: files 23 s, knowledge registry 3 s, draft again 50 s, indexes 29 s, the rest is cleanup.

## What the probe did not show

- **There was no real second dump.** The imitation is an edit of the same dump. The case "an article was deleted and created again under a new id" is not depicted: it yields two knowledge rows with one title. A real check needs a dump from another month — another 6 GB.
- **There is no application.** The data was put in by one-off code in the database language. How the schema fits onto .NET is not checked.
- **During a reload the draft is closed for reading** for about a minute and a half. Whether that is a problem depends on when the reload is run.
- **The author's layer is tiny** — hundreds of rows.
- **Link kinds were not merged.** 73 wordings for 76 links; the "same as …" field exists, nobody used it.
- There is no epistemic status in the data of probe 007: the field is empty for all claims.
- There is no kind of knowledge and no Wikidata id: the fields are empty until `page_props` and Wikidata are loaded.

## How to look

- pgAdmin: `http://127.0.0.1:5050`, opens only from this PC, no password needed. Server "Atlas" → database `atlas_probe` → schemas `atlas` and `draft`.
- The containers `atlas-pg-probe` and `atlas-pgadmin` start together with Docker.
- The database password is in `data\pg\postgres-password.txt`, outside git. The database port is not open to the outside.
- The `probe` schema in the database is one-off code of this probe and does not belong to the proposal.
- The table comments in the database are in English (the author's decision, discussion 2, §31); at the first check they were in Russian.
