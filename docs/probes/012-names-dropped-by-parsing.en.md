# Probe 012 — names lost when parsing Wikipedia

- **Date:** 8 December 2026
- **Status:** done; the conclusions are hypotheses of the assistant
- **Question:** are the weak spots of finding a knowledge item under another name (probe 011) a matter of the search method or of the data itself? Was Wikipedia processed well?
- **Russian:** [`012-names-dropped-by-parsing.ru.md`](012-names-dropped-by-parsing.ru.md). The author reads and approves the Russian version; this one mirrors it.

The author's questions (discussion 2, §40): «а может ли быть что проблема не в нашем способе хранения данных, а в самих данных что мы получили. качественно ли мы их обработали?» (could it be that the problem is not in our way of storing data but in the data itself that we got? did we process it well?) and «получится установить причину почему такие слабые результаты?» (will it be possible to establish why the results are so weak?)

## Short answer

- **The cause of the weak numbers of probe 011 is mostly the test set, not the search and not the data.** Of the 594 names that word search did not find, 365 are written not in Cyrillic, and 57 are not another name of the same knowledge at all but its part or a neighbouring thing. On names of the same knowledge, word search finds 93%, not 80%.
- **The parsing did drop three kinds of names:** the text of links ("how other articles call an article"), bold names from the first paragraph, and the mark that a redirect leads to a section, not to an article.
- **This affects the search numbers only slightly:** the restored names add 2.5 points to word search on the whole set and 1.9 points on names of the same knowledge. The model adds more: 3.3 points.
- **The value of the lost names lies elsewhere — in precision.** If a title occurs as link text, the most frequent target is the right knowledge in 94.5% of cases. On 17 real names from the AI, link text named the right knowledge first in 14 cases; the best method of probe 011 did so in 13.
- **Link text knows which meaning is the usual one:** «Терция» (Third) is the interval 28 times, the tuning 15, the unit of time 5. And it keeps silent when there is no such knowledge, whereas a search will always return five similar ones.
- **The large model is not better than the small one here either:** on its own it is weaker (74% against 79%), paired with words it is the same (89.5% and 89.8%).
- **Restoring these names costs one pass over the dump:** 11.5 minutes.

## What was done

Code: `prototype/tools/probe_names/`, the output of the calculations is in `out/` next to it. Data is in the `atlas_probe` database, schema `probe_names` (5.7 GB).

**What the parsing of probe 006 did with names.** Checked against the code of `prototype/tools/probe_text/parse.py`:

- from the link `[[Диоксид углерода|углекислый газ]]` the target «Диоксид углерода» (Carbon dioxide) remained, and the text «углекислый газ» (carbon dioxide gas) was thrown away;
- bold in the first paragraph («**Цикл Кальвина**, или **восстановительный пентозофосфатный цикл**…») was stripped, and the names were not remembered;
- a redirect to a section («Обратная пропорциональность» → «Пропорциональность», section «Обратная пропорциональность») was recorded as a synonym of the whole article.

**The new pass over the dump** (`extra_names.py`, 690 seconds) collected all of this:

| What | How many |
|---|---|
| Links with their own text | 45,683,079 |
| "Knowledge — link text" pairs | 6,848,575 |
| of them not in the registry of names | 6,184,316 |
| of them occurring 5 times or more | 944,118 |
| Bold names at the start of articles | 2,110,141 |
| of them not in the registry of names | 861,658 |
| Redirects to a section | 57,965 — 2% of all redirects |

**Comparison with probe 011.** The same 3000 hidden redirects and the same 23 real names from the AI. The question: is the hidden name among the link texts and bold names of its article.

**Breakdown of the set by kinds of names** (`causes.sql`). All 3000 names are sorted by what kind of name it is. The Cyrillic names that differ from the title by words (763) were labelled by three helpers on Sonnet: the same knowledge, a part of the article's subject, a neighbouring thing. The assistant reviewed 34 pairs from the labelling and disagrees with two or three.

## What turned out

### 1. Why the numbers of probe 011 are weak

The share of names for which the right knowledge got into the top five. "Words" is a search by spelling and by words of the text without a model.

| Kind of name | Names | Words | Small model | Large model | Words + small | Words + large |
|---|---|---|---|---|---|---|
| Differs by spelling | 1730 | 98.9% | 95.7% | 89.9% | 99.8% | 99.7% |
| Not in Cyrillic | 507 | 28.0% | 55.2% | 54.0% | 67.5% | 66.3% |
| The same knowledge, other Russian words | 643 | 76.8% | 59.6% | 54.0% | 86.5% | 86.0% |
| Part of the article's subject | 67 | 52.2% | 26.9% | 25.4% | 59.7% | 59.7% |
| Neighbouring thing, not the same knowledge | 49 | 49.0% | 42.9% | 44.9% | 63.3% | 67.3% |
| All 3000 | 3000 | 80.2% | 78.6% | 73.8% | 89.8% | 89.5% |

What follows from this:

- **Names not in Cyrillic** are Latin names of species and foreign spellings of personal names: «Loricifera» → «Лорициферы», «Sophie Elkan» → «Элькан, Софи». This is 365 of the 594 misses of word search. An AI that writes in Russian does not name knowledge this way. The model's advantage in probe 011 comes almost entirely from here: it knows that the Latin and the Russian name are one.
- **Part and neighbouring thing** (116 names) are not synonyms: «Прямоугольников формула» (Rectangle rule) → «Численное интегрирование» (Numerical integration), «Штукатурная смесь» (Plaster mix) → «Штукатурка» (Plaster). Finding an article by such a name is not the same as recognizing the knowledge. A miss cannot be counted as an error here.
- **The real weakness is 149 Russian synonyms in other words** that words do not find: former names («Ленский острог» → «Якутск»), abbreviations («ТулГУ» → «Тульский государственный университет»), translations and calques («Глобулярный кластер» → «Шаровое звёздное скопление», «Набор инструкций» → «Система команд»), designations («Е462» → «Этилцеллюлоза»).

On names of the same knowledge (the first and the third rows, 2,373 names):

| | Words | Small model | Large model | Words + small | Words + large |
|---|---|---|---|---|---|
| Names of the same knowledge | 92.9% | 85.9% | 80.2% | 96.2% | 96.0% |

### 2. What the lost names give

The same kinds of names. "Lost" means the hidden name is among the link texts or bold names of the right article and is in the top five by frequency.

| Kind of name | Lost only | Words | Words + lost | Words + small + lost | Words + large + lost |
|---|---|---|---|---|---|
| Differs by spelling | 46.6% | 98.9% | 99.2% | 99.8% | 99.8% |
| Not in Cyrillic | 7.9% | 28.0% | 32.0% | 69.8% | 67.9% |
| The same knowledge, other Russian words | 28.3% | 76.8% | 82.7% | 90.0% | 90.2% |
| Part of the article's subject | 19.4% | 52.2% | 64.2% | 67.2% | 68.7% |
| Neighbouring thing | 22.4% | 49.0% | 57.1% | 69.4% | 73.5% |
| All 3000 | 35.1% | 80.2% | 82.7% | 91.3% | 91.1% |
| Names of the same knowledge (2,373) | — | 92.9% | 94.8% | 97.2% | 97.2% |

Of the 149 Russian synonyms not found by words:

| Who finds them | How many of 149 |
|---|---|
| Lost names | 38 |
| Small model | 62 |
| Large model | 59 |
| None of the three | 58 |

**The lost names are not a replacement for the model and not the cause of the weak numbers.** They cover a quarter of the real misses, the model 40%.

### 3. What the lost names are actually good for

**Precision.** Word search and the model always return five similar knowledge items. Link text is either there or it is not:

| | Names out of 3000 | The right knowledge is first |
|---|---|---|
| The name occurs as link text | 740 | 699 — 94.5% |
| The name is in bold in exactly one article | 611 | 596 — 97.5% |

**Real names from the AI.** 23 names from probes 007 and 009, the answer is known for 17.

| Method | The right knowledge first, out of 17 |
|---|---|
| By spelling, whole database | 9 |
| Small model, whole database | 10 |
| Large model, whole database | 9 |
| By spelling among neighbours | 11 |
| Small model among neighbours | 13 |
| Large model among neighbours | 12 |
| **Link text** | **14** |

Link text is the best here by first place, and it needs neither neighbours nor a model. In the top five it has the same 14, the small model among neighbours has 15: for three names of 17 there is no link text at all. The AI names knowledge with everyday names — the same ones the authors of articles use: «Углекислый газ» (Carbon dioxide gas) leads to «Диоксид углерода» (Carbon dioxide) 175 times, «Византийская империя» (Byzantine Empire) to «Византия» (Byzantium) 110 times.

**Ambiguous names.** Link text knows which meaning is the usual one:

- «Терция» (Third) — «Терция (интервал)» (Third (interval)) 28 times, «Терция (строй)» (Third (tuning)) 15, «Терция (единица времени)» (Third (unit of time)) 5;
- «Дефляция» (Deflation) — «Дефляция (экономика)» (Deflation (economics)) 27 times, «Дефляция (геология)» (Deflation (geology)) 3.

**When there is no such knowledge.** For six names of 23 there is no ready knowledge in the database. For three, link text keeps silent («Вращение Луны» (Rotation of the Moon), «Восприятие музыки» (Music perception), «Рассудочная деятельность животных» (Rational activity of animals)), for two it names a close one («Приливное замедление» (Tidal deceleration) → «Приливное ускорение» (Tidal acceleration); the author decided it is one knowledge item, §39), for one it gives all the meanings with frequencies.

### 4. The lost names cannot be taken as synonyms wholesale

The assistant reviewed 60 random names each that are not in the registry.

**Link texts** are mostly not new names:

- about 40% — the same title in another case: «калитву», «асмэру», «натальи макаровой»;
- about 20% — a person in a different word order: «якоб баккер», «мурзакевич н.н.»;
- about 15% — a title without the disambiguation in parentheses: «дубок» → «Дубок (Псковская область)»;
- about 25% — words from a sentence, not a name: «францию» → «Сборная Франции по футболу (до 17 лет)», «2019» → «Чемпионат Казахстана по футболу 2019».

Truly new names among the 60 are a handful. That is why the gain over word search is small: it finds cases and word order on its own.

**Bold names** are cleaner:

- 39% — a title without the disambiguation in parentheses (counted over all 861,658);
- about a quarter — real other names: «остров серральво» → «Остров Жака Кусто», «кгу» → «Кокшетауский государственный университет»;
- about 15% — a person in the usual word order;
- about 10% — parsing garbage.

**One text — one knowledge item?** Of the 1.51 million texts that occurred three times or more: 72.0% have one target, for 80.3% the most frequent target takes 80% or more of the uses, for 5.9% — less than half.

### 5. A redirect to a section is a part, not a synonym

57,965 redirects lead to a section of an article. In the registry 57,957 of them are recorded as synonyms of the whole article: «Обратная пропорциональность» = «Пропорциональность», «Белый пиар» = «Связи с общественностью», «Феодальная зависимость» = «Феодализм».

In the test set there are 64 of them. Among those labelled by the helpers there are 34: 31 are a part or a neighbouring thing, 3 are the same knowledge. A redirect to a section is a ready-made sign "this is not the same knowledge".

## What the probe did not show

- **The set consists of redirects that are already in the real registry.** The probe shows how well the lost names cover "other names in general". How much they will add for titles that are neither in headings nor in redirects can be seen only from the 23 real names — that is few.
- **The labelling of kinds of names was done by helpers on Sonnet**, checked by the assistant on 34 pairs of 763.
- **The shares in section 4 are an estimate by eye** over 60 names of each kind.
- **Synonyms from Wikidata were not checked:** there is no permission to download them. The 58 Russian synonyms that nobody finds are former names, abbreviations, translations; Wikidata is a likely source of exactly such names.
- **Templates are not expanded.** Names that a template substitutes (an article's infobox) were not collected.
- **Bold names are taken from the first 1500 characters of an article.**
- **The rule "which link texts to count as a name"** has not been chosen: the frequency threshold and the share of the most frequent target are left for the probe when building the draft.

## What follows

The assistant's hypotheses.

- **The data was processed incompletely, but the result of probe 011 hardly changes because of this.** The conclusion "version 1 reconciles names without a model" stands.
- **The parsing for the draft additionally collects three kinds of names.** The price is the same pass, plus 11.5 minutes if done separately.
- **A bold name is a name of the knowledge with a mark of its source.** A title without parentheses already leads to a disambiguation page; the rest are candidates for synonyms.
- **Link text is not synonyms but a separate table "how the knowledge is called" with a frequency.** It answers two questions of reconciliation: which knowledge is usually called this, and which meaning of an ambiguous name is the usual one.
- **A redirect to a section is stored with the mark "name of a part".** In reconciliation it gives the outcome "close knowledge", not "the same".
- **The reconciliation rule of probe 011 does not change in form.** In step 2, candidates by link text, ordered by frequency, are added; in step 3 the AI receives them together with the others. The author entrusted the choice of the rule to the assistant (§41); the rule is adopted with this addition, the author can cancel it.
- **The remaining 58 synonyms** are an argument for asking the author for permission to download Wikidata, not an argument for a model: the small model finds only 62 of the 149. The permission was given on 8 December (§41).
