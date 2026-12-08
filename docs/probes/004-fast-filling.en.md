# Probe 004 — fast filling of the database

- **Date:** 30 November 2026
- **Status:** closed on 8 December 2026 — the way of filling is chosen by the author's decisions (discussion 2, §27, §28, §49); what closes it is at the end of the document
- **Question:** how to get a skeleton of knowledge (titles, areas, links) quickly, without spending 22 seconds of AI on each knowledge item.
- **Russian:** [`004-fast-filling.ru.md`](004-fast-filling.ru.md). The author reads and approves the Russian version; this one mirrors it.

## What was done

Area: physics. Scripts: `prototype/tools/probe_fill/`.

**Method 1 — Wikipedia and Wikidata by requests** (`probe.py`). Wikipedia lists of "vital articles", then for each topic: the Wikidata id, the Russian title, links to other topics.

**Method 2 — AI labelling in a batch** (`probe_llm.py`). Sonnet receives 60 English titles from the same list and in one call returns for each a Russian title and 4–6 links with a family and a kind.

## What turned out

Method 1:

- The lists themselves downloaded fast: 12 requests gave 10,896 topics of level 4 across all areas and 1,185 topics of physics of level 5, with the nesting of sections.
- After that we hit a limit: Wikipedia answered with a "too many requests" refusal and a pause of 31 seconds. In 15 minutes 160 requests went through, while physics alone needs several hundred.
- The author stopped the probe: "мы кажется уже выяснили что это будет долго. нужна альтернатива" (it seems we have already found out that this will be long; we need an alternative). Wikidata passports and links by hyperlinks were not obtained, their quality was not measured.

Method 2, one batch of 60 topics:

| What | Value |
|---|---|
| Time | 76 seconds for 60 topics — 1.3 seconds per knowledge item |
| Topics returned | 60 of 60, all with a Russian title |
| Links | 317, about 5 per knowledge item |
| Wrong families | 0 |
| Distinct link kinds | 244 for 317 links |
| Links inside the same batch | 94 (30%) |
| Model output | 12,900 tokens |

- Russian titles and links look sensible by eye: "Электромагнит" (Electromagnet) → "изобретён кем" (invented by whom) → "Уильям Стёрджен" (William Sturgeon), "Магнит" (Magnet) → "природный магнит из" (natural magnet from) → "Магнетит" (Magnetite).
- The model keeps the six families without errors.
- The free "kind" sprawls: almost every link has its own wording ("используется в" (used in), "используется для создания" (used for creating), "принцип лежит в основе" (the principle underlies)). An open list of kinds without merging into common ones does not work.

Recalculated for the whole level 4 list (10,896 topics): about 180 calls, 3.8 hours in a row or about an hour in four threads. That is about 2.3 million output tokens — a noticeable load on a subscription that is shared with work. The probe did not measure the share of the limit.

## Method 3 — ready dumps (a proposal, not checked)

The author's words on the result of method 2: "нам нужен стабильный способ загрузить огромное количество знаний в сервис" (we need a stable way to load a huge amount of knowledge into the service).

AI labelling in batches does not answer this: it depends on the subscription limit and cannot handle millions of knowledge items. A stable way is the dump files of the Russian Wikipedia: downloaded whole, updated once a month, no limit on the number of requests.

Sizes from the list at dumps.wikimedia.org (dump of 2 November 2026):

| File | What it gives | Size |
|---|---|---|
| page | titles of all articles — knowledge | 304 MB |
| redirect | redirects — synonyms | 38 MB |
| page_props | Wikidata id of an article | 59 MB |
| pagelinks + linktarget | links between articles — raw links | 897 + 234 MB |
| categorylinks + category | categories — areas, with no limit on their number | 330 + 12 MB |
| langlinks | titles in other languages | 314 MB |
| pages-articles | article texts | 5,954 MB |

Without texts — about 2.2 GB. The AI stays only where it is needed: the route for a question, the link kind and the card on entering a knowledge item.

Not checked: how many articles are real knowledge and not lists and service pages; how long parsing and loading into PostgreSQL takes on the author's PC; the size of the database; the quality of categories as areas.

### Method 3 — what came out

The author allowed downloading seven tables (about 1.9 GB). From the main site the speed was 0.2 MB/s; from the Umeå University mirror (`ftp.acc.umu.se`, from the official list of mirrors) — 16 MB/s, and everything downloaded in a minute and a half. Checksums were compared with the official ones and matched. The files are in `C:\AtlasData\ruwiki\`, outside the repository. Script: `prototype/tools/probe_fill/dumps.py`, numbers: `result_dumps.json`.

| What | How many |
|---|---|
| Articles | 2,126,235 |
| Of them disambiguation pages, lists, years, stubs shorter than 2 KB | 283,115 |
| Knowledge left | 1,843,120 |
| Of them with a Wikidata id | 1,831,528 (99.4%) |
| Redirects (synonyms) | 2,886,665; 1.5 per knowledge item on average, 44% of knowledge has none |
| Links from articles | 179.8 M, of them to existing articles 153.7 M |
| Outgoing links per knowledge item | half has up to 47, every tenth has more than 175 |
| Knowledge with a hundred or more incoming links | 324,259 |
| Knowledge with a thousand or more incoming | 7,798 |
| Categories in use | 546,902; half of the knowledge has up to 5 categories |

What is visible:

- The method is stable and the volume is huge: 1.8 M knowledge items with synonyms, identifiers, areas and links.
- **The composition is not the one in the PoC.** Of 40 random knowledge items about twelve are people, about twelve are villages and municipalities, then albums, films, cameras. Concepts like "Физическая комедия" (Physical comedy) or "Памятниковедение" (Monument studies) are a handful. Selection by knowledge type is needed; the type is in Wikidata, not in these tables.
- **Raw links are noisy.** The most linked articles are "Россия" (Russia), "Часовой пояс" (Time zone), "Wayback Machine", "VIAF", "Почтовый индекс" (Postal code): these are links from templates and infoboxes, not links of meaning. Without cleaning, the number of links per knowledge item is overstated.
- A hundred links per knowledge item is the usual case (324 thousand knowledge items), not a rare one. Depth in the design is needed seriously.

Reading time on the author's PC: five small tables — from 24 seconds to 13 minutes each. The measurement for the links table is unusable: 28 hours, apparently the PC went to sleep. The first interrupted run read it for more than 17 minutes. The Python script is single-threaded; a real load needs a different way of reading.

## Questions to the author, unanswered

Asked in the session of 1 December 2026, the author did not answer:

1. People, places, films and albums — are they also knowledge of the atlas, or does it hold only concepts, phenomena and theories? Selection by type depends on the answer.
2. Selection by type needs Wikidata data. The author's permission covered only seven tables of the Russian Wikipedia; do not download article texts or the Wikidata dump without separate permission.

## What the probe did not show

- Accuracy of facts in the links: six topics out of sixty were checked by eye.
- How many duplicates merging the batches gives: one knowledge item under different titles in different batches.
- The share of the subscription limit for a full run.
- Loading into PostgreSQL and the size of the database.
- Selection by knowledge type: it needs the Wikidata dump, which was not downloaded.
- How many links remain after cleaning template links.
- Batch queries to Wikidata through its query language: not tried.

## What goes into the spec

- The list of topics from Wikipedia works as a list of knowledge: it is obtained in seconds.
- AI labelling in batches works and is an order of magnitude cheaper than a card per knowledge item.
- The link kind cannot be left as a free phrase: a step of merging into a common list is needed.
- The Wikidata passport — one request on entering a knowledge item, not in advance for all.

## What closes the probe

The probe is closed on 8 December 2026. The author gave no separate decision "I choose method 3": the way took shape from the author's decisions on the later probes. Section numbers refer to discussion 2 (`docs/concept/discussion-02-claude.ru.md`). The questions to the author above were answered later; the answers are here.

**The chosen way of filling:**

1. **The skeleton is the dump files of the Russian Wikipedia** (method 3): titles, synonyms, article texts. The draft is reloaded as a whole, the author's layer only grows (§28). Loading into the database takes 67 seconds (probe 008).
2. **Links are built the mixed way** (§27): candidates come from the links in the article text, the AI picks and may add its own. Not in batches in advance, but when a knowledge is first entered.
3. **Wikidata comes from the file on every reload** (§49): the identifier, the kind of a knowledge, the aliases. Not by one query per topic.
4. **The kind of a knowledge comes from labelled Wikidata classes** (probe 016, §51).

**The answers to the two questions:**

1. People, places and works are knowledge of the atlas too (§20–21). They are not dropped but told apart by kind.
2. The author allowed downloading the article texts on 7 December (§24) and the short Wikidata dump on 8 December (§41).

**What of "did not show" was closed later:**

| Question | Closed by |
|---|---|
| Loading into PostgreSQL and the size of the database | probe 008: 67 seconds, 5.8 GB |
| Selection by the kind of a knowledge | probes 005, 013, 016: 97.7% of the articles have a kind |
| How many links remain after cleaning template links | probe 006: links from the text are a third of the raw ones, and 95.5% of reader transitions go along them |
| The time to read the table of links | not needed: links are taken from the texts, parsing takes 11.5 minutes (probe 006) |

Left unanswered: the share of the subscription limit; the accuracy of facts in links on a large sample — the author decided that ideal accuracy is not the goal (§25).

**What of the section "What goes into the spec" is outdated:**

- "AI labelling in batches" is not taken: links are written when a knowledge is entered.
- "The Wikidata passport — one request on entering a knowledge item" is replaced: Wikidata is taken from the file for the whole base (§49).
- "The link kind cannot be left as a free phrase" stays: in the table schema it is a dictionary of link kinds with merging of wordings.
