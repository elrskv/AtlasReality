# Probe 019 — Wikidata aliases in the registry of names

- **Date:** 8 December 2026
- **Status:** done; the aliases are in the draft. The selection rule is the assistant's choice on the author's behalf, and the author can cancel any line of it
- **Question:** which Wikidata aliases can be put into the registry of names without spoiling what the registry already knows, and what does it give?
- **Russian version:** [`019-wikidata-aliases-in-the-registry.ru.md`](019-wikidata-aliases-in-the-registry.ru.md)

The author approved (discussion 2, §49, item 4): Wikidata aliases are added to the registry of names with a mark of the source; ambiguous ones are settled by the accepted reconciliation rule (§41). Probe 013 counted 271 thousand new names. Here they are sorted into cases and loaded.

## The answer in short

- **195,202 names of 126,616 articles are added to the registry.** Each carries a source mark: 1 — an article title, 2 — a redirect, 3 — a Wikidata alias.
- **Of 1.39 million aliases the registry already knew 78%.** Another 76 thousand new ones are not taken: 61 thousand coincide with the name of a disambiguation page, 15 thousand with the title of another article.
- **Most often it is a person's name in the natural order:** "Август Вагнер" for "Вагнер, Август Фёдорович". This is exactly how the AI writes names.
- **92% of the added names belong to one knowledge.** The other 15 thousand are ambiguous: reconciliation settles them by the neighbours, as approved.
- **The name lookup did not slow down:** fractions of a millisecond before and after. The registry grew from 896 to 924 MB.
- **On the test set of probe 011 the aliases give +2.0 points** on top of words and the small model: 89.8% → 91.8%. The selection rule took no name away from the set.
- **The script can be run again:** rows are not duplicated, and after a draft reload it puts the aliases back in a minute.

## The selection rule

An alias of an article becomes its name unless one of six conditions holds. They are checked in order.

| No. | An alias is not taken if | How many | Why |
|---|---|---|---|
| 1 | it belongs to a disambiguation page | 25,693 | a disambiguation page is not a knowledge |
| 2 | it has no letters or is shorter than three characters | 3,955 | "71", "10^9", "ГО", "SJ" are not names but designations with a dozen meanings |
| 3 | the article already has this name | 1,085,225 | a title or a redirect of Wikipedia |
| 4 | it is the name of a disambiguation page | 61,230 | Wikipedia itself calls the name ambiguous |
| 5 | it is the title of another article | 14,977 | the title wins anyway |
| 6 | more than five articles carry it | 242 | it is a description, not a name: "зелёный" (green), "ТЮЗ" (youth theatre), "Сурб Аствацацин" (a church dedication) |
| | **added** | **195,202** | |

Before the comparison an alias is cleaned: stress marks ("Таштаго́л") and extra spaces are removed.

**What is added although the name is not unique.** An alias that redirects to another article in Wikipedia, and an alias shared by several articles. The name becomes ambiguous, and reconciliation picks the knowledge by the neighbours in the route or the card — this is the author's "ambiguous ones are settled by the reconciliation rule".

| Added names | How many |
|---|---|
| the only owner of the name | 179,937 |
| the name is also a redirect to another article | 12,762 |
| an alias of several articles at once | 2,503 |

### Why lines 4 and 5 are the most disputable

**The name of a disambiguation page (61 thousand).** Mostly these are names of people: "Юрий Гриценко" is both a disambiguation page and an alias of one of the people called so. If the alias were added, the service would go straight to that person and not notice the others: by its rule a disambiguation page is consulted only when no knowledge has the name. A silent error is worse than an honest "I do not know", so these names are held back.

They are not lost: they stay in the table `probe_alias.decided` with the reason. It is a ready list of meanings for ambiguous names, which the draft lacks. To use it, reconciliation must first learn to treat such a name as ambiguous rather than certain.

**The title of another article (15 thousand).** "Англия" (England) is an alias of the article "Kingdom of England", but there is also an article "Англия". Reconciliation by exact title takes that one and never reaches the alias. Adding such a name is useless.

### Examples

The only owner of the name:

| Alias | Article |
|---|---|
| Август Вагнер | Вагнер, Август Фёдорович |
| метод Герона (Heron's method) | Итерационная формула Герона |
| отопительная батарея (heating battery) | Радиатор отопления |
| депрессия (расстройство) | Большое депрессивное расстройство |
| ННФ (NSF) | Национальный научный фонд |
| фиктивное лицо | Симулякр |
| Лабиринт (Минос) | Кносский лабиринт |

The name became ambiguous — reconciliation decides by the neighbours:

| Alias | Article with the alias | Where the redirect led |
|---|---|---|
| Штаты (the States) | Соединённые Штаты Америки | Штат (state) |
| Пьер Кроза | Кроза, Пьер | Кроза (семья) — the family |
| Сёмга | Семга (река) — a river | Атлантический лосось — Atlantic salmon |
| алый (scarlet) | Красный цвет (red) | Алый цвет |
| Russia | (232) Россия — an asteroid | Россия |
| Александр Бальмен | two people with this name | — |

Wikidata is clearly not always right: "Сёмга" as a river and "Russia" as an asteroid are weaker names than Wikipedia's choice. When the neighbours give a tie, reconciliation takes the larger article, that is, the salmon and the country.

What was added: 159,975 names in Cyrillic, 31,383 without Cyrillic (Latin names of species, asteroid designations like "1978 VL1", names in English), 3,844 mixed. Names not in Cyrillic are kept: they are exact and fire only on a full match.

## Measurements

| What | Before | After |
|---|---|---|
| Names in the registry of the draft | 5,022,964 | 5,218,166 |
| Size of the table with indexes | 896 MB | 924 MB |
| Name lookup by the query of the service ("Энтропия", "Борис Бугаев", "Сёмга") | 0.06–0.3 ms | 0.06–0.45 ms |
| Search by the beginning of a name ("метод гер") | about 0.3 s by the note in the service code | 0.13 s |

The whole script takes 56 seconds, the insert itself 2 seconds.

### The test set of probe 011

3,000 names that redirect to an article in Wikipedia; the test pretends the registry does not know them. Found means the needed article is among the first five answers.

| Kind of name | Names | Words | Words and the small model | Wikidata aliases | All together | With the large model |
|---|---|---|---|---|---|---|
| spelling differs | 1,730 | 98.9% | 99.8% | 29.8% | 99.9% | 99.9% |
| not in Cyrillic | 507 | 28.0% | 67.5% | 11.6% | 71.4% | 78.9% |
| same knowledge, other words | 643 | 76.8% | 86.5% | 34.4% | 90.7% | 91.8% |
| a part of the article's subject | 67 | 52.2% | 59.7% | 16.4% | 68.7% | 71.6% |
| a different, related thing | 49 | 49.0% | 63.3% | 12.2% | 67.3% | 71.4% |
| **total** | **3,000** | **80.2%** | **89.8%** | **27.2%** | **91.8%** | **93.4%** |

- The aliases know 27% of the hidden names and add 2.0 points to words with the small model. On "same knowledge, other words" it is 86.5% → 90.7%.
- Probe 013 quoted 2.3 points: it counted the aliases together with the Wikidata labels. This probe did not take the labels.
- The selection rule took no name of the set away: the column is the same with all aliases and with the selected ones.

### What it gives the service now

The service of probe 017 reconciles names by exact match only. For it the aliases are 195 thousand new exact names. The three knowledge items "outside the registry" that the service has already created ("Вращение Луны", "Приливное замедление", "Восприятие музыки") are not among the Wikidata aliases: in these three cases the aliases would not have helped.

## What was done

Code: `prototype/tools/probe_alias/`, the output of the calculations is in `out/` next to it. Schema `atlas` was not changed, only read. A backup of the author's layer was made before the work.

| Step | What | Time |
|---|---|---|
| 1 | `explore.sql`: the aliases by case and examples for choosing the rule | 1 minute |
| 2 | `add_aliases.sql`: a verdict for every alias (`probe_alias.decided`), the insert into `draft.name` with source 3, the lookup timed before and after | 56 s |
| 3 | A second run of `add_aliases.sql`: 195,202 removed, 195,202 inserted, no repeats | 56 s |
| 4 | `measure.sql`: the test set, the search of the service, examples | seconds |

After a draft reload (`reload.sql` empties `draft.name`) run `add_aliases.sql` again. The script compares the aliases only with titles and redirects, so a second run sees the same picture and gives the same result.

The working table `probe_alias.decided` takes 0.5 GB; it can be dropped, the script creates it again.

## What the probe does not show

- **How the aliases work on real routes.** The measurement is on hidden redirects, not on names the AI writes. Three names "outside the registry" from the service are too few for a conclusion.
- **How many ambiguous names reconciliation settles correctly.** 15 thousand names became ambiguous; how often the neighbours pick the right knowledge was not measured.
- **The accuracy of the aliases themselves.** The examples were read by the assistant; there are descriptions instead of names ("Место первого свидания", "the place of the first date", for an amphitheatre in Pavlovsk) and errors of Wikidata. The share was not counted (discussion 2, §25).
- **The Wikidata labels.** For 420 thousand articles the Russian Wikidata label matches no name of the article. The probe did not examine them.
- **A reload.** The script is checked by a second run, but not after a real draft reload.

## What follows

1. **Wikidata aliases are the third source of names of the registry,** loaded by the script after every reload. The author's decision (§49) is carried out.
2. **The selection rule of six lines** is the assistant's choice on the author's behalf ("decide yourself", §41), and the author can cancel any line. It goes into spec 001.
3. **61 thousand names held back wait for a reconciliation that handles ambiguity:** a name with a disambiguation page must count as ambiguous even when exactly one knowledge has it. This is a change of the service, not of the data.
4. **The Wikidata labels** are a possible next source of names; first look at what is in those 420 thousand.
