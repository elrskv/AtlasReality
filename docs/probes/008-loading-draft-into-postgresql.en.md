# Probe 008 — loading the draft into PostgreSQL

- **Date:** 7 December 2026
- **Status:** done
- **Question:** how long does it take to load the draft into PostgreSQL on the author's PC, how much space does it take, and how fast are the neighbours of a knowledge found.
- **Russian:** [`008-loading-draft-into-postgresql.ru.md`](008-loading-draft-into-postgresql.ru.md). The author reads and approves the Russian version; this one mirrors it.

The probe checks the author's decisions on the data model (discussion 2, §28): two layers, link candidates stored in the database in full. The author's layer is not part of the probe: it is small.

## Short answer

- **Loading with indexes takes 67 seconds.** The whole draft is rebuilt from the dump file in a quarter of an hour.
- **Size: 5.8 GB.**
- **The neighbours of a knowledge are found in 1–2 milliseconds**, a title in fractions of a millisecond. Storing the candidates in the database in full is feasible.

## What was done

Scripts: `prototype/tools/probe_pg/`. The load files are in `data\probe_pg\`, outside git; the counters are in `prepare_result.json`, the load output in `load_out.txt` next to the scripts.

1. `prepare.py` took the result of the text parsing (probe 006) and in 2 minutes built three files in a format PostgreSQL loads directly.
2. The author installed Docker. It runs PostgreSQL 18.7 from the official `postgres:18` image: container `atlas-pg-probe`, data in the volume `atlas_pg_probe`, no ports open to the outside.
3. `load.sql` created three tables, loaded the files, built the indexes and ran the queries for the measurements.

Server settings: shared memory 2 GB, index-build memory 1 GB. Docker was given 20 threads and 16.6 GB of memory.

## Loading and size

| Table | Rows | Load time | Index build time | Data size | Index size | Total size |
|---|---|---|---|---|---|---|
| Records with first paragraph | 2,132,569 | 10.8 s | 1.4 s | 0.96 GB | 0.05 GB | 1.0 GB |
| Names | 5,022,964 | 6.9 s | 10.2 s | 0.55 GB | 0.35 GB | 0.9 GB |
| Link candidates | 45,416,821 | 14.7 s | 22.8 s | 1.9 GB | 1.9 GB | 3.9 GB |
| **Total** | | **32 s** | **34 s** | | | **5.8 GB** |

- The model proposal estimated the database at 6–7 GB. The measurement is 5.8 GB.
- A full rebuild of the draft: text parsing 11.5 minutes, file preparation 2 minutes, loading 1 minute. "Reload at least once a month" is feasible.
- The Docker volume took 10.6 GB: a write-ahead log was added to the database, and it is freed over time. The Docker disk is on C.

## Query speed

| Query | Time |
|---|---|
| Find a knowledge by title, ignoring case and "ё" ("энтропия" (entropy), "ссср" (USSR), "демон максвелла" (Maxwell's demon)) | 0.2–0.4 ms |
| A hundred outgoing candidates of "Энтропия" (Entropy) with titles, place and transitions | 1.3 ms |
| How many knowledge items link to "Энтропия" (305) | 2.1 ms |
| How many knowledge items link to "Россия" (Russia) (205,569) | 283 ms |
| The hundred most-travelled incoming candidates of "Россия" with titles | 118 ms |
| Knowledge within two steps of "Энтропия" (2,243) | 4.7 ms |
| Knowledge within two steps of "Россия" (126,310) | 122 ms |
| Common neighbours of "Энтропия" and "Чёрная дыра" (Black hole) (3) | 0.5 ms |
| Neighbours of one random knowledge, average over a thousand | 0.012 ms |

- Reconciliation after generation is a lookup by title. A dozen titles from the text are checked in a few milliseconds.
- Entering a knowledge means reading its outgoing candidates. Milliseconds against the 20 seconds of generation.
- Hub articles are two orders of magnitude slower, but even "Россия" answers in fractions of a second.
- A knowledge has 24.6 candidates on average, half of the knowledge items have up to 15, the largest number is 4,545.

## What came out while preparing the files

| Record kind | How many |
|---|---|
| Knowledge | 1,849,217 |
| Disambiguation page | 224,703 |
| Short stub (under 2 KB) | 37,342 |
| List | 17,392 |
| Year or date | 3,915 |

- All 2.13 M articles are loaded, record kind is a column. The selection of probe 004 is not lost and can be changed without a reload.
- 2,109,601 records have a first paragraph.
- There are 5.02 M names: 2.13 M article titles and 2.89 M redirects. Ignoring case and "ё", 6,814 names lead to several records at once — reconciliation must return "ambiguous" for them.
- **There are 45.4 M candidates, not 54 M**, as in the model proposal. The estimate counted links to any article; here only links from knowledge to knowledge.
- By place: body text 30.3 M, lead section 9.9 M, infobox or template 5.2 M.
- Reader transitions exist for 2.47 M candidates (5%).
- 1,753 of the 1.85 M knowledge items have no candidate at all.

What did not make it into the candidates:

| Reason | Links |
|---|---|
| The link comes from a record that is not a knowledge | 5.36 M |
| The target is not among the articles (most often the article is not written yet) | 4.74 M |
| The target is a year or date | 3.76 M |
| A link in a footnote or reference section | 1.67 M |
| The target is a short stub | 0.18 M |
| The target is a list | 0.17 M |
| The target is a disambiguation page | 0.16 M |

## What the probe did not show

- **One run, right after loading.** The data was in memory. The time of the first query after a PC restart was not measured.
- **Route search over the graph was not checked.** Two steps from a knowledge is a stub; the route itself, from a question to 4–7 knowledge items, was not built.
- **Search by part of a title and with typos was not checked.** Only the exact title was found.
- The database has no kind of knowledge and no Wikidata id: they need `page_props` and Wikidata.
- Links to disambiguation pages (158 thousand) were dropped. Some of them are real links recorded inaccurately.
- Links to short stubs were dropped together with the stubs. Whether to count an article under 2 KB as not a knowledge is a rule of probe 004, the author did not approve it.
- The probe tables are one-off. They are not the product schema.

## What follows

The assistant's hypotheses:

- The decision "candidates in the database in full" is confirmed by the measurement: 3.9 GB and milliseconds per query.
- There is no need to prepare neighbours in advance for the sake of speed: the database returns them faster than they can be shown.
- A separate penalty for hub articles is not needed for speed. Whether it is needed for the quality of the route remains an open question.

## How to run it again

**Outdated since 8 December 2026:** the container now runs all the time, and its volume also holds the author's layer (probe 010). The volume must not be removed: see the data-safety rule (discussion 2, §35). The one-off tables of this probe were wiped in probe 010.

- Start: `docker start atlas-pg-probe`
- Reload: `docker exec atlas-pg-probe psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -v dir=/load -f /sql/load.sql`
