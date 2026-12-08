# Probe 013 — Wikidata for the whole base: kind of a knowledge, names, links

- **Date:** 8 December 2026
- **Status:** done; the author approved conclusions 1–4 (discussion 2, §49), the rest are the assistant's hypotheses
- **Question:** what does the short Wikidata dump give all 1.85 million articles of the draft, and what does it cost to parse it on the author's PC?
- **Russian version:** [`013-wikidata-for-the-whole-base.ru.md`](013-wikidata-for-the-whole-base.ru.md)

The author allowed downloading the short Wikidata dump and the `page_props` table (discussion 2, §41). Probe 005 looked at 10,000 knowledge items through queries to the service and estimated a full load by queries at 60 hours. Here it is the whole base from a file.

## The answer in short

- **The dump is parsed in 53 minutes and loaded into the database in 80 seconds.** 43.8 GB of archive is 1.08 TB of text, 8.3 billion lines. In the database the result takes 4.4 GB.
- **99.3% of the articles have a Wikidata identifier,** 95.8% have a statement about their kind.
- **The kind of a knowledge is obtained for the whole base, and the shares match probe 005:** people 33%, places 31%, works 11%, organizations 6%, events 5%.
- **Concepts live in the remainder — 8.9% of the base, 164 thousand articles.** These are the articles that fell into none of the named kinds.
- **The class tree of Wikidata leaks:** by it, 237 thousand places are "works" or "organizations" at the same time. It does not work without an order of precedence between kinds.
- **Wikidata adds few names:** 271 thousand new ones to 5.02 million; a third of them is already a name of another knowledge. For word search plus a model this gives 2.3 points (89.8% → 92.1%).
- **The links of Wikidata are a passport, not a way on:** 13.4 million statements between articles, but they are citizenship, country, awards, occupation. Half of these pairs are not in the text of the article at all. The author's decision "the AI builds the graph" is confirmed on the whole base.
- **Along the way:** 46% of the articles have a one-line Russian description, 58% have dates, 29% have coordinates.

## What was done

The code: `prototype/tools/probe_wd/`, the output of the calculations is in `out/` next to it. The data is in the database `atlas_probe`, schema `probe_wd`. The schemas `atlas` and `draft` were not changed.

| Step | What | Time |
|---|---|---|
| 1 | `page_props.py`: the "article — Wikidata identifier" mapping from the `page_props` table | seconds |
| 2 | `load_page_props.sql`: loading the mapping into the database | seconds |
| 3 | `wikidata_parse.py`: parsing the dump | 3164 s (53 minutes) |
| 4 | `load_wikidata.sql`: loading into the database, indexes, the class tree | 80 s |
| 5 | `measure.sql`, `measure_models.sql`: the measurements | minutes |

**The dump.** `wikidata-20261202-truthy-BETA.nt.bz2`, 43,814,898,953 bytes, the SHA1 matches the official list. "Short" means: only the statements in force, without sources and qualifiers.

**Parsing.** A bz2 archive is unpacked by one core: 75 MB of text per second, about four hours for the whole file. So the file is cut into pieces and each one is unpacked by its own process (19 processes): bz2 blocks are found by their mark in the bit stream. The result is 340 MB of text per second.

A check: 5.9 GB of text were unpacked both ways, 13 pieces — no differences.

**What was collected.** Only Russian labels, descriptions and aliases; "item — property — item" statements for the articles of the Russian Wikipedia; dates and coordinates.

| What | Rows |
|---|---|
| Russian labels of all Wikidata items | 9,545,162 |
| Russian descriptions of the items of our articles | 1,924,095 |
| Russian aliases of the items of our articles | 1,426,279 |
| "Item — property — item" statements | 29,236,801 |
| Dates and coordinates | 2,406,980 |
| "Class — ancestor" pairs by the "subclass of" property | 2,600,357 |

## Coverage

The draft has 1,849,217 articles.

| The article has | Articles | Share |
|---|---|---|
| a Wikidata identifier | 1,836,677 | 99.3% |
| a Russian label | 1,819,941 | 98.4% |
| an "instance of" statement (P31) | 1,770,681 | 95.8% |
| a Russian description | 845,693 | 45.7% |
| a Russian alias | 750,586 | 40.6% |
| a "subclass of" statement (P279) | 127,402 | 6.9% |

Descriptions and aliases match the sample of probe 005 (46.6% and 40.7%).

The Russian label in Wikidata equals the title of the article for 57% of the articles, and for 71% without the qualifier in brackets. For the rest it is another spelling: "Борис Бугаев" for the article "Бугаев, Борис Павлович".

## The kind of a knowledge

The method: the classes of an article are taken from its "instance of" statements (P31), and for every class all its ancestors by "subclass of" (P279). If a root of a kind is among the ancestors, the article gets that kind. There are 16 roots and 9 kinds. When several fit, the senior one is taken, in this order: service page, person, living organism, fictional, celestial body, place, organization, work, event.

| Kind | Articles | Share | Probe 005, sample |
|---|---|---|---|
| person | 614,928 | 33.3% | 33% |
| place | 567,958 | 30.7% | 30% |
| work | 205,735 | 11.1% | 10% |
| organization | 104,482 | 5.7% | 6% |
| event | 90,909 | 4.9% | 5% |
| living organism (taxon) | 66,241 | 3.6% | — |
| celestial body | 16,019 | 0.9% | — |
| service page | 12,117 | 0.7% | — |
| fictional | 7,127 | 0.4% | — |
| **the remainder: no named kind** | **163,701** | **8.9%** | |

The remainder has three parts.

| Part | Articles | What is inside (by a sample) |
|---|---|---|
| has a class, but not of a named kind | 85,165 | chemical substances, peoples, languages, diseases, positions, genres, theorems, mathematical concepts |
| "subclass of" only, not called an instance | 39,053 | almost all concepts: "Transcendental number", "Displacement current", "Authorization", "Fold mountains" |
| neither a class nor a subclass | 39,483 | mixed: "Mahler's conjecture", "Block copolymer", but also a street in Perm; 12,540 of them have no identifier |

**The class tree leaks.** 236,861 places also fit another root. The most frequent pairs: "place and work" — 160,943, "organization and place" — 50,824. The cause is in the subclass chains of Wikidata itself; which chains lead from a place to a work was not examined. The order of precedence removes this, but the order itself is the assistant's choice.

The accuracy of the kind was not measured by hand on a sample. The ground is the author's accuracy bar (§25).

## Names

The test set of probes 011 and 012: 3,000 names, and for each one the right knowledge is known. "Wikidata found it" means: the name is exactly equal to the Russian label or an alias of the item of the right knowledge.

The share of names found, %:

| Group of names | Names | Words | Small model | Large model | Wikidata | Words + Wikidata | Words + small | Words + large | Words + small + Wikidata | Words + large + Wikidata |
|---|---|---|---|---|---|---|---|---|---|---|
| the spelling differs | 1730 | 98.9 | 95.7 | 89.9 | 49.2 | 99.4 | 99.8 | 99.7 | 99.9 | 99.7 |
| not in Cyrillic | 507 | 28.0 | 55.2 | 54.0 | 14.0 | 37.1 | 67.5 | 66.3 | 72.4 | 71.6 |
| the same knowledge, other words | 643 | 76.8 | 59.6 | 54.0 | 38.3 | 85.5 | 86.5 | 86.0 | 91.3 | 91.3 |
| a part of the article's subject | 67 | 52.2 | 26.9 | 25.4 | 17.9 | 64.2 | 59.7 | 59.7 | 70.1 | 70.1 |
| a different, related thing | 49 | 49.0 | 42.9 | 44.9 | 14.3 | 55.1 | 63.3 | 67.3 | 67.3 | 69.4 |
| **all** | **3000** | **80.2** | **78.6** | **73.8** | **39.7** | **84.3** | **89.8** | **89.5** | **92.1** | **91.9** |

Four names without a group are not in the table.

What is seen:

- Wikidata adds 4.1 points to words, and 2.3–2.4 points to words with a model.
- It is strongest on real synonyms ("the same knowledge, other words"): words without a model rise from 76.8% to 85.5%. Of the 149 synonyms not found by words Wikidata knows 56; of the 79 found neither by words nor by the models — 30.
- Examples of what was found: "Данциг" → "Гданьск" (Danzig → Gdańsk), "Провансальский язык" → "Окситанский язык" (Provençal → Occitan), the abbreviations "ТулГУ" and "УДН", "ЙХВХ" → "Тетраграмматон", "Старый Завет" → "Ветхий Завет".
- The large model is no better than the small one here either.
- Names not in Cyrillic hardly grew: only Russian labels and aliases were collected. English labels are in the dump; this probe did not take them.

**Aliases of Wikidata against the registry of names.**

| | Names |
|---|---|
| Aliases of the articles ("knowledge — name" pairs) | 1,339,008 |
| Already in the registry for the same knowledge | 1,067,779 (79.7%) |
| New | 271,229 |
| of the new ones — already a name of another knowledge | 88,595 |
| of the new ones — not in Cyrillic | 33,920 |

The new names by a sample: reorderings ("Борис Бугаев"), abbreviations ("платформа 2349 км"), real synonyms ("метод Герона" — Heron's method, "выключатель" — a switch). Some are ambiguous ("Фердинанд" belongs to four articles, "Алжир" to an asteroid) and some are wrong (the name of one person on the article about another).

## Links

Statements with both ends among the articles of the draft: 13,425,287, which is 12,647,154 pairs. 96.9% of the articles have at least one such link; a typical article has from 2 to 15. There are 1,308 properties.

A comparison with the candidates from the text of the articles (45.4 million, probe 006):

| A Wikidata pair | Pairs | Share |
|---|---|---|
| is in the text of the article in the same direction | 6,105,768 | 48.3% |
| is there only in the reverse direction | 402,542 | 3.2% |
| is not in the text | 6,138,844 | 48.5% |

The most frequent properties: "instance of" — 1.54 million, "country" — 0.78 million, "country of citizenship" — 0.70 million, "located in" — 0.58 million, "award received" — 0.53 million, "occupation" — 0.51 million, "place of birth" — 0.48 million. This is the questionnaire of a person or a place, not where it is interesting to go next.

Links between concepts are few: "subclass of" — 104,934, "part of" — 80,165, "has part" — 82,331. Together 267 thousand, 2% of all.

## Conclusions

The author approved items 1–4 on 8 December (§49). Items 5 and 6 are the assistant's hypotheses.

1. **Wikidata is taken from the file as a whole.** An hour of machine time instead of 60 hours of queries. It can be repeated at every reload of the draft.
2. **The kind of a knowledge comes from the classes of Wikidata with an order of precedence.** 91% of the articles get a named kind. The rule for concepts (an open item of the roadmap) can be built from the remainder: 164 thousand articles, of which 39 thousand "subclass only" are concepts almost certainly.
3. **Add the aliases of Wikidata to the registry of names with a mark of the source.** The gain is modest, but these are real synonyms that exist nowhere else. Ambiguous names are handled by the reconciliation rule (§41); no separate rule is needed.
4. **The links of Wikidata do not become ways on.** They stay a passport and material for checking facts, as decided after probe 002. "Subclass of" and "part of" may hint the kind of a link to the AI — worth checking when the spec is written.
5. **The one-line description** suits as a caption where there is no card yet: under the name of a way, beyond the edge of the data. 46% of the articles have one.
6. **Dates and coordinates** are a reserve for a time axis and a map. An idea, not in the roadmap.

## What the probe does not show

- The accuracy of the kind: no sample was checked by hand.
- Labels in other languages: not collected. One more pass is needed, 53 minutes.
- Qualifiers and sources of the statements: the short dump does not have them.
- The quality of the Russian descriptions: not looked at.
- How to update: the dump is of 2 December 2026; the difference between two dumps was not measured.
- The articles without an identifier (12,540): why it is missing was not examined.

## What is left on the disk and in the database

| Where | What | Size |
|---|---|---|
| `data\wikidata\` | the dump and the SHA1 lists | 43.8 GB |
| `data\probe_wd\` | the result of parsing, five tables | 1.25 GB |
| `data\probe_pg\wd\` | a copy for loading into the database | 1.25 GB |
| the database `atlas_probe`, schema `probe_wd` | the loaded tables and the class tree | 4.4 GB |

All of this can be restored from the dump in an hour. The copy for loading is a duplicate and can be deleted.
