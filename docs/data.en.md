# Atlas data — what is needed and where from

- **Updated:** 8 December 2026
- **Status:** a summary of facts from probes and analyses. The way of filling the base is not chosen by the author.
- **Russian:** [`data.ru.md`](data.ru.md). The author reads and approves the Russian version; this one mirrors it.

One document about data: why the application needs it, what already exists, what can be taken and what it costs. Details are in probes 002, 004, 005, 006, 007, 008, 009, 010, 011, 012 and in `reports/atlas-knowledge-base-sources.ru.md`.

## The task is not "pull in all of Wikipedia"

The product's task: the author asks a question, gets a route and walks through knowledge items. Data from others is needed for three things:

| What is needed | Why | Where from |
|---|---|---|
| Name registry: title, synonyms, identifier | One knowledge item — one star; the AI cannot invent a knowledge item | Russian Wikipedia, **already on disk** |
| Kind of knowledge: concept, person, place… | Layout and selection | Wikidata only |
| Neighbour candidates | What the AI chooses links from | Links between Wikipedia articles |

Everything else — the card, the kind of link, the explanation, the route — is written by the AI as the author moves.

## What is already on disk

`C:\AtlasData\ruwiki\` — seven tables of the Russian Wikipedia of 2 November 2026, 1.9 GB, outside the repository.

| What | How many |
|---|---|
| Knowledge items after removing lists, dates and stubs | 1,843,120 |
| Of them with a Wikidata identifier | 1,831,528 (99.4%) |
| Synonyms (redirects) | 2,886,665 |
| Raw links between articles | 153.7 M |
| Categories | 546,902 |

`C:\AtlasData\wd_probe\` — Wikidata passports and classes for 10,000 random knowledge items (probe 005).

On drive C 316 GB are free (measured on 7 December 2026).

### The second PC (work since the evening of 7 December 2026)

The repository is `D:\Projects\AtlasReality`. The data lies inside it in `data\`, the folder is excluded from git. There is no `C:\AtlasData` folder on this PC: the seven tables and the data of probe 005 are not here.

`data\ruwiki\`:

| File | Size | Check |
|---|---|---|
| `ruwiki-20261201-pages-articles.xml.bz2` — article texts, the dump of 1 December 2026 | 6,080,226,024 bytes | SHA1 matched the official list from dumps.wikimedia.org |
| `clickstream-ruwiki-2026-11.tsv.gz` — reader transitions for November 2026 | 78,299,209 bytes | The archive reads to the end; not checked against a checksum |
| `ruwiki-20261201-page_props.sql.gz` — the link "article — Wikidata identifier", downloaded on 8 December (§41) | 62,196,533 bytes | SHA1 matched the official list |
| `ruwiki-20261201-sha1sums.official.txt`, `.mirror.txt` | 35 KB each | Checksum lists from the main site and from the mirror, identical |

- The transitions file has 4,214,471 lines and 423.4 M transitions: 2,779,655 lines are transitions by a link from article to article, 1,330,439 are arrivals from outside, 104,377 are other.
- Downloaded from the Umeå mirror. The texts came at about 60 MB/s (by three measurements of the file size), the whole file in about three minutes.
- On drive D about 920 GB are free, on C — 149 GB.

`data\ruwiki_parsed\` — the result of parsing the texts, probe 006, 3.8 GB. It is produced from the texts file in 11.5 minutes, storing it is not required.

| File | What is in it | Size |
|---|---|---|
| `pages.tsv` | 2,132,569 articles: number, title, size, a disambiguation mark, the number of links by place | 0.23 GB |
| `redirects.tsv` | 2,891,328 redirects — synonyms | 0.24 GB |
| `leads.tsv` | the first paragraph of each article | 0.8 GB |
| `links.tsv` | links from the text with a place mark, 62 M | 2.1 GB |
| `cats.tsv` | categories written in the text | 0.38 GB |

There are no Wikidata identifiers in the texts: they come from the `page_props` table. It was downloaded on 8 December and loaded into the database (probe 013): 99.3% of the articles of the draft have an identifier.

`data\probe_pg\` — the files for loading the draft into PostgreSQL, probe 008, 2.2 GB. Produced from `data\ruwiki_parsed\` in 2 minutes. The link texts, bold names and redirects to a section of probe 012 are there too, 2.4 GB: produced by a pass over the dump in 11.5 minutes.

| File | What is in it | Rows | Size |
|---|---|---|---|
| `knowledge.tsv` | all articles with the record type (knowledge, disambiguation page, list, date, stub) and the first paragraph | 2,132,569 | 0.93 GB |
| `names.tsv` | article titles and redirects | 5,022,964 | 0.43 GB |
| `candidates.tsv` | link candidates: from knowledge to knowledge, place of the link, reader transitions | 45,416,821 | 0.86 GB |

The files are loaded into PostgreSQL 18.7 in the Docker container `atlas-pg-probe`; on 9 December the database moved to a PostgreSQL 19 Windows service (ADR 0007), without the probe 011 vectors. The throwaway tables of probe 008 are replaced by the schema from proposal 02 (probe 010):

| Schema | What is in it | Size |
|---|---|---|
| `draft` — the draft | articles 2,132,569, names 5,022,964 and 195,202 Wikidata aliases (probe 019, +28 MB), link candidates 45,416,821; since 8 December — the kind of a knowledge from Wikidata, `draft.kind`, 1,807,194 rows (probe 016) | 5.8 GB + 172 MB |
| `atlas` — the author's layer | the knowledge registry 2,132,572 and the data of probes 007 and 009: 10 descriptions, 76 links, 6 questions | 0.3 GB |

- A reload of the draft takes about two minutes; the plain load without the knowledge registry in probe 008 took 67 seconds.
- pgAdmin is the container `atlas-pgadmin`, `http://127.0.0.1:5050`, only from this PC. Both containers start together with Docker.
- Images: `postgres:18` — 0.68 GB, `dpage/pgadmin4` — 0.63 GB.
- The database password is in `data\pg\postgres-password.txt`, outside git.

### Database backups

The author's decision (discussion 2, §35): data in the database must not be lost.

- Since 9 December the database is a PostgreSQL 19 Windows service, data in `D:\Postgres\18\data` ([ADR 0007](adr/0007-database-outside-docker.en.md)). Backups are put in `data\backup\` on the same physical drive D.
- Scripts are in `prototype\tools\db_backup\`:
  - `backup.ps1 -Scope author` — the author's layer (schema `atlas`). 8 December: 40 MB, 3 seconds.
  - `backup.ps1 -Scope full` — the whole database. 8 December: 10.2 GB, 5 minutes, 36 tables.
  - `verify.ps1 -Name <file>` — restores the author's layer from a backup, a full one included, into a temporary database and compares the number of rows in each table. 8 December: in both backups all 13 tables matched. The draft and the vectors of the full backup were not checked by a restore: that takes an hour and 25 GB.
- What can be restored by what:

| What | Can it be obtained again | How |
|---|---|---|
| The author's layer: descriptions, links, questions, the trail, knowledge ids | **no** | only from a backup |
| The draft | yes, 2 minutes | a reload from the files in `data\probe_pg\` |
| The vectors of probe 011 | yes, about two hours: computation on the graphics card 21 and 52 minutes, indexes 18 and 22 minutes | recompute or a full backup |

- Restoring the author's layer into an empty database: `pg_restore -d <database> --no-owner <file>`, then a reload of the draft (`reload.sql`): knowledge ids are kept, because the knowledge registry lies in the author's layer.
- What is missing: backups outside this PC; backups on a schedule. For now a backup is made by hand.

## What is known about the composition

By probe 005, 10,000 random knowledge items:

| Kind | Share |
|---|---|
| person | 33% |
| place | 30% |
| work | 10% |
| organization | 6% |
| event | 5% |
| natural object | 5% |
| concept | 3% |
| artifact | 3% |
| undetermined | 3% |
| overview | 2% |

- Concepts, counting labelling errors, are about 5%, on the order of 90–100 thousand across the whole base. The number is rough.
- People, places, natural objects are determined reliably. Concepts worst of all: about 40 correct out of 60 when checked by eye.
- A Russian title exists for 99% of knowledge items, a description for 47%, synonyms for 41%.

## What is known about links

- Wikidata is not suitable for transitions: half of the links are empty classification, causes and applications are almost absent (probe 002).
- Raw Wikipedia links are noisy: many links come from templates. The most connected articles are "Россия" (Russia), "Часовой пояс" (Time zone), "Wayback Machine" (probe 004).
- A hundred links on a knowledge item is common: 324 thousand knowledge items have a hundred or more incoming links.
- The eight link kinds of the PoC did not fit; three layers are accepted: family, kind, statement (analysis 01).
- A free-form "kind of link" from the AI spreads out: 244 wordings for 317 links. A merging step is needed (probe 004).

By probe 006 — the links written in the article text:

| | Raw | From the text | Lead only |
|---|---|---|---|
| Links | 153.7 M | 55.3 M | 12.3 M |
| Outgoing for half of the knowledge items — up to | 47 | 17 | 5 |
| Knowledge items with a hundred or more incoming | 324,259 | 69,903 | 12,754 |

- Two thirds of raw links are set by templates. They carry 4.5% of reader transitions; links from the text carry 95.5%.
- Footnotes and the sections "Примечания" (Notes), "Литература" (Literature), "Ссылки" (Links) — 1.4 M links, almost nobody follows them.
- In the articles that are read, readers follow 60% of the lead's links, 39% of the infobox's links and 28% of the main text's links.
- Hub articles remain: 186 thousand articles link to "Россия" (Russia) from the text.
- Reader transitions exist from 19% of knowledge items and lead into 32%: this is a weight, not the basis of the graph.
- When the AI chooses the links, hub articles do not get into them: zero out of 146 links (probe 007).
- From memory the AI names knowledge items that are in the registry: 67 out of 70, eleven through synonyms. 14 of its 70 links are absent from Wikipedia articles and are meaningful at the same time (probe 007).
- The first paragraph exists for 99.75% of knowledge items, half of them up to 173 characters. By eye: in 5 of 40 there is a hole where a template stood.
- Link candidates from knowledge to knowledge id 45.4 M: 30.3 M from the main text, 9.9 M from the lead, 5.2 M from infoboxes. Reader transitions exist for 5% of them. Without a single candidate: 1,753 knowledge items (probe 008).
- Ignoring case and "ё", 6,814 names lead at once to several records (probe 008).
- A route for a question (probe 009, six questions): from the AI's memory 32 steps out of 36 were found in the database, six of them by a synonym; two thirds of adjacent steps are joined by a direct link. A neighbourhood of 40 knowledge items around the anchor ones contains 23 of the 32 knowledge items the AI named from memory: general concepts ("Свет" (Light), "Звук" (Sound), "Цена" (Price)) are not in it.
- In PostgreSQL the neighbours of a knowledge item are found in 1–2 ms, a title in 0.2–0.4 ms, the knowledge items two steps from "Россия" (Russia) (126 thousand) in 122 ms. A knowledge item has 24.6 candidates on average, half of them up to 15 (probe 008).
- From "Энтропия" (Entropy), in three transitions there are 64.6 thousand knowledge items (0.6 s), in four — 587 thousand, almost a third of the base (2.8 s). The shortest path between two knowledge items is 3–4 transitions, found in 10–120 ms (analysis 02, `prototype/tools/probe_schema/deep_walk.sql`).

## What is known about finding knowledge under another name

By probe 011 ([`probes/011-finding-knowledge-under-another-name.en.md`](probes/011-finding-knowledge-under-another-name.en.md)): 3000 hidden synonyms, the needed knowledge item in the top five.

| Method | Finds | Price |
|---|---|---|
| By spelling and by words of the text, without a model | 80% | 1 GB in the database, a minute of preparation; search by spelling — 91 ms |
| The small model (`multilingual-e5-small`) | 79% | 21 minutes on the graphics card, 2.9 GB + index 3.6 GB, a service with the model |
| The large model (`USER-bge-m3`) | 74% | 52 minutes, 4.8 GB + index 4.8 GB |
| Words and the small model together | 90% | |

- On Russian titles of non-people, words and the small model are equal, except for the group "entirely different words": there words find 52%, the model 26%.
- **The `pgvector` index with default settings returned 65–71% of the exact answer.** The numbers above are exact search: 0.7 s per query for the small model, 4.2 s for the large one.
- Searching among the neighbours of a knowledge item is more accurate than searching the whole base when there are hundreds of neighbours; when there are about ten — it does not find.
- No method reports that there is no suitable knowledge item.

What is left after the probe:

- In the database there is the schema `probe_vec`, 19 GB of 31: the vectors of both models with indexes, a copy of titles and first paragraphs, results.
- The containers of the model service `atlas-embed` and `atlas-embed-big` are stopped, not deleted; the models are in the volume `atlas_embed`. The service image takes 8.2 GB on drive C.
- The extensions `pg_trgm` and `vector` are installed in the database; `vector` was installed as a package inside the container, so after the container is recreated it has to be installed again.

## What is known about the names the parsing dropped

By probe 012 ([`probes/012-names-dropped-by-parsing.en.md`](probes/012-names-dropped-by-parsing.en.md)). The parsing of probe 006 kept only the target of a link, removed bold marking and recorded a redirect to a section as a synonym of the whole article.

| What | How many | Not in the registry of names |
|---|---|---|
| Pairs "knowledge item — link text" (from 45.7 million links with their own text) | 6,848,575 | 6,184,316; used 5 times or more — 944,118 |
| Bold names at the beginning of articles | 2,110,141 | 861,658 |
| Redirects to a section | 57,965 | recorded in the registry as synonyms of the article |

- Collecting all this is one pass over the dump, 11.5 minutes; the files are 2.4 GB in `data\probe_pg\`.
- **The cause of the weak numbers of probe 011 is the composition of the test set:** of the 594 misses of word search, 365 are names not in Cyrillic, 57 are a part of the article's subject or a neighbouring thing, 149 are Russian synonyms in other words. On names of the same knowledge item words find 92.9%, with the small model 96.2%, with the large one 96.0%.
- **The dropped names add little to the search:** 2.5 points to words on the whole set, 1.9 on names of the same knowledge item. Of the 149 synonyms not found they cover 38, the small model 62, the large one 59, nobody 58.
- **But they are exact:** if a name occurs as a link text, its most frequent target is the needed knowledge item in 94.5% of cases. Of 17 real names from the AI, link text named the needed one first in 14; the best method of probe 011 in 13.
- Link text knows the usual meaning of an ambiguous name («Терция»: the interval 28, the tuning 15, the unit of time 5) and is silent when there is no such knowledge item.
- **Link texts cannot be taken as synonyms:** among those absent from the registry are grammatical cases, word order in names of people, words of a sentence. Bold names are cleaner: 39% are the title without brackets, about a quarter are real other names.
- In the database there is the schema `probe_names`, 5.7 GB.

Probe 018 ([`probes/018-first-three-ways.en.md`](probes/018-first-three-ways.en.md)) — which candidates to show first:

- The chance that the AI chooses a candidate: a link in the first paragraph — 3.1 times the average, a link back — 2.1 times, a hundred and more reader transitions — 4 times. A place as a target — half the average, an overview — a fifth.
- The order by these signals with a correction for the kind of a knowledge is the function `draft.first_ways`: 1.7 ms for 366 candidates, 10 ms for 1,997.
- In the database there is the schema `probe_ways`, 124 MB; working files are in `data\probe_ways\`.

Probe 020 ([`probes/020-areas-of-knowledge.en.md`](probes/020-areas-of-knowledge.en.md)) — what the base knows about areas of knowledge:

- **Wikidata itself names areas:** 6,491 concept articles are somebody's field of work, genre or sport; for 4,255 of them a parent among the other areas is named.
- **Categories from the text of the articles:** 6.7 million marks, 516 thousand categories, 3.7 per article; a fifth of the marks are administrative and biographical. There is no category tree on this PC, and it is not needed: in a category with five or more articles the most frequent area takes 85% on average.
- **Occupations:** 7,502 different ones, the first 600 cover 93% of the statements.
- **Place and time:** 79% of the articles have a place (country, territory, coordinates), 58% have a date; for concepts, 21% and 12%.
- **The large area, one of eighteen,** by the sum of the votes of Wikidata, the categories and the links is right for 92% of the articles of the sample (81% of the concepts); the whole base takes a minute and a half, the result is the table `probe_areas.area`.
- **The areas are in the draft** (after the author's decision, §57): `draft.large_area` (18 large areas), `draft.area` (the large areas of every article, 1.85 million rows), `draft.area_node` (6,491 area nodes), `draft.area_node_parent` (5,730 pairs), `draft.area_tie` (a knowledge and its area nodes, 1.3 million rows). 254 MB in all, loading takes 35 seconds (`prototype/tools/probe_areas/to_draft.sql`). 39% of the articles have an area node, 56% of the concepts.
- In the database there is the schema `probe_areas`, 1.6 GB; working files are in `data\probe_areas\`.

## What can be downloaded

The texts of the Russian Wikipedia and the reader transitions were downloaded on 7 December to the second PC (see above). On 8 December the author allowed the `page_props` table and the short Wikidata dump (discussion 2, §41). The rest is not downloaded. Each needs the author's permission.

| What | Size | What it gives |
|---|---|---|
| The `page_props` table of the Russian Wikipedia of 1 December | 59 MB | **Downloaded on 8 December.** The link "article — Wikidata identifier". The other six tables are not needed on the second PC: titles, synonyms, links and categories come from the texts (probe 006) |
| The Wikidata dump, short, of 2 December 2026 | 43.8 GB (bz2); 67 GB (gz) | **Downloaded on 8 December** (bz2, 43,814,898,953 bytes, the SHA1 matches the official list) into `data\wikidata\`, parsed and loaded into the database — [probe 013](probes/013-wikidata-for-the-whole-base.en.md). The result of parsing is in `data\probe_wd\` (1.25 GB), its copy for loading in `data\probe_pg\wd\`, in the database — the schema `probe_wd` (4.4 GB; 5.5 GB with the tables of probe 016) |
| The Wikidata dump, full | 104 GB | The same with sources. Not recommended |
| The search dump of the Russian Wikipedia | 11.5 GB | The lead paragraph, templates, popularity. The composition is not checked |

- From the Umeå university mirror in probe 004 the speed was 16 MB/s, from the main site 0.2 MB/s.
- Wikidata is on the Umeå mirror: the short and full dumps of 2–4 December 2026 (checked on 7 December).

### What is in the short Wikidata dump

Checked on 7 December on the first 4 MB of the compressed file `latest-truthy.nt.gz`: 425 thousand lines, 814 entities. These are the very first and largest entities ("Бельгия" (Belgium), "счастье" (happiness), "Джордж Вашингтон" (George Washington)); shares across the whole dump may differ.

- Russian titles, descriptions and synonyms **exist**: in the sample a Russian title exists for 776 entities out of 814, a description for 724.
- Classes and superclasses (P31, P279) exist — the kind of knowledge can be determined.
- Links to Wikipedia articles **do not exist**. The link "article — identifier" comes from the `page_props` table of the Russian Wikipedia.
- About 80% of the sample's lines are titles, descriptions and synonyms in all languages; each title is written three times. After selecting Russian and the needed properties only a small part remains.
- Compression in the sample is 11.6 times: 67 GB of gz unpack to about 780 GB of text. It has to be read as a stream, without unpacking to disk.

## What queries cost instead of downloading

Measured in probe 005: a query for 50 knowledge items to Wikidata takes about 6 seconds, the service periodically asks to wait.

| Volume | Time |
|---|---|
| One knowledge item on entry | seconds, unnoticeable next to the 20 seconds of the card |
| 10,000 knowledge items | 20 minutes |
| All 1.83 M | about 60 hours |

Queries to Wikipedia on a single topic in probe 004 ran into the refusal "too many requests".

## Two ways of filling

| | As we go | Everything onto the disk at once |
|---|---|---|
| In essence | The name registry from what is already downloaded; the kind and the neighbours by query when entering a knowledge item | Download the Wikipedia and Wikidata texts, parse them, load them into the database |
| To download | nothing | about 50 GB |
| Machine time | none | Wikipedia texts — 11.5 minutes, measured in probe 006; preparation and loading into the database — 3 minutes, measured in probe 008; Wikidata — 53 minutes of parsing and 80 seconds of loading, measured in probe 013 |
| Dependence on other people's services | at every step | none |
| A route for a question | only through the AI and the name registry | can search the whole graph |
| Risk | service failures, a slow first entry | parsing may take longer than estimated |

The ways do not exclude each other: the first works at once, the second can be added later.

## What is not checked

- Wikidata: labels in other languages, the difference between two dumps. The accuracy of the kind of a knowledge was looked at by probe 016 on small samples. The time and the volume of parsing are checked by probe 013.
- A route for a question is checked on six "school" questions (probe 009). A question at the junction of distant areas is not checked.
- Search by part of a name and with typos: checked on hidden synonyms by probe 011, on typos — not.
- A reload with a real second dump: in probe 010 another dump is imitated by editing the same one. To check, a dump of another month is needed, another 6 GB.
- The speed of the first query after a PC reboot: the measurements of probe 008 were taken right after loading.
- A penalty for hub articles ("Россия" (Russia), "США" (USA)) in a graph search without the AI: cleaning by link place does not remove them.
- Neighbours through the author's eyes: the author has not read the links of probe 007.
- A name "outside the registry": it is decided to create a new knowledge item (discussion 2, §28). In probes 007 and 009, 7 names out of 106 did not match the database; for five of the six without an article in the database the same or a close knowledge item was found (probe 011). How the AI decides "the same, close or new" is not checked.
- What to define areas by: Wikipedia categories or closeness in meaning. There are fewer categories from the text than in the tables.
- The rule for concepts: probe 016 ([`probes/016-rule-for-concepts.en.md`](probes/016-rule-for-concepts.en.md)) sets the kind of 97.7% of the articles from labelled Wikidata classes; there are 93.6 thousand concepts. Checked by the assistant reading 388 articles; the author has not read the borders. How many concepts hide in the other kinds is not measured. The tables of the probe are `probe_wd.c_*` (1.1 GB), the working files of the labelling are in `data\probe_concept\` (1 MB).
- Synonyms from Wikidata are checked by probe 013: of the 149 synonyms not found by words Wikidata knows 56; it adds 2.3 points to word search with a model. There are 271 thousand new names, a third of them already a name of another knowledge. Probe 019 ([`probes/019-wikidata-aliases-in-the-registry.en.md`](probes/019-wikidata-aliases-in-the-registry.en.md)) added 195,202 of them to the registry with a source mark; 61 thousand that coincide with the name of a disambiguation page are held back. The aliases alone, without the Wikidata labels, give +2.0 points. After a draft reload run `prototype/tools/probe_alias/add_aliases.sql`. The working table is `probe_alias.decided`, 0.5 GB, it can be dropped. Not checked: how the aliases work on names the AI writes; how many ambiguous names reconciliation settles correctly.
- Which link texts to count as a name of a knowledge item: the frequency threshold and the share of the most frequent target are not chosen.

## What the author decided about data

- Wikidata is the passport of a knowledge item and the check of facts; the links are built by the AI (29 November).
- A stable way to load a huge number of knowledge items is needed (30 November).
- People, places, works are knowledge items too (7 December).
- Only what has permission can be downloaded: seven tables of the Russian Wikipedia. Queries to Wikidata for a probe on 10 thousand knowledge items are allowed (7 December).
- The texts of the Russian Wikipedia and the reader transitions may be downloaded, into a folder inside the project's working folder (7 December, evening). The whole Wikidata dump — no permission.
- The database has two layers: the draft from the dumps is reloaded, the author's layer only grows. Link candidates are in the database in full. A knowledge item "outside the registry" is created (7 December, evening, §28).
- Downloading the short Wikidata dump and the `page_props` table is allowed (8 December, §41).
- The author installed Docker on the second PC; PostgreSQL for the probe runs in it from the official image (7 December, evening, §29).
