# Probe 011 — finding knowledge under another name: without a model and with one

- **Date:** 8 December 2026
- **Status:** done; the rule at the end is adopted by the assistant on the author's instruction (§41), the author can cancel it
- **Question:** the AI named a knowledge item, but there is no exact title in the database. Does the database find the same knowledge under another name by searching words, or is a model needed that compares texts by meaning?
- **Russian:** [`011-finding-knowledge-under-another-name.ru.md`](011-finding-knowledge-under-another-name.ru.md). The author reads and approves the Russian version; this one mirrors it.

The author allowed the probe and the download (discussion 2, §33) and asked to compare the method without a model and with one (§34): "а точно ли нам тут нужны модели ИИ? это же слабые небольшие. чем они помогут?" (are we sure we need AI models here? they are weak and small. How will they help?).

## Short answer

- **Version 1 does not need a model.** Word search finds the right knowledge in the top five in 80% of cases, a model in 74–79%. On their own they are equal.
- **A model complements words, it does not replace them:** together they give 90%. This is the known price of going without a model: 10 points.
- **The large model is not better than the small one** on this task: 74% against 79%.
- **Searching among the neighbours** of the knowledge in whose card or route the name appeared is the most accurate method when there are enough neighbours.
- **The ready-made index for vectors cannot be taken as is:** with default settings it lost a third of the answers. Because of this the first numbers of the probe were too low; the error was found and fixed.
- **No method knows that there is no suitable knowledge.** It always returns five similar ones. The AI must decide "the same, close or new".

## What was done

Code: `prototype/tools/probe_meaning/`, the output of the calculations is in `out/` next to it. Data is in the `atlas_probe` database, schema `probe_vec`.

**Test set.** 3000 random redirects of the Russian Wikipedia. A redirect is another name of an article: someone typed it instead of the title. The name is hidden from the registry, and the method must find the article it leads to. Three groups:

| Group | How many | Example: name → article |
|---|---|---|
| Differs by spelling | 1730 | "Жак Бувресс" (Jacques Bouveresse) → "Бувресс, Жак" (Bouveresse, Jacques) |
| Part of the words shared | 597 | "Нечернозёмная зона" (Non-Chernozem zone) → "Нечерноземье" (Non-Chernozem region) |
| Entirely different words | 673 | "УрФУ им. Б. Н. Ельцина" (UrFU named after B. N. Yeltsin) → "Уральский федеральный университет" (Ural Federal University) |

A separate slice was counted: "a Russian title, not a person" — 855 names out of 3000. It is closest to what the AI names. The other 2145 are names of people and titles not in Cyrillic.

**Methods without a model:**

- **by spelling** — similarity by letter triples against all 4.59 M titles and synonyms (the `pg_trgm` extension);
- **by words of the text** — a search of words, taking Russian endings into account, in the article's title and first paragraph.

**Methods with a model.** A model turns a text into a set of numbers, a vector; texts close in meaning give close vectors. For each of the 1,849,217 knowledge items a vector was computed for the text "title. first paragraph". The name is also turned into a vector, and the nearest ones are searched.

- the small model — `intfloat/multilingual-e5-small`, 384 numbers per knowledge item;
- the large one — `deepvk/USER-bge-m3`, 1024 numbers, trained on Russian.

The models run on the author's graphics card in a separate container; the `pgvector` extension stores and searches the vectors. The numbers below are exact search: the name is compared with each of the 1.85 M vectors.

**Real cases.** 23 names that the AI gave in probes 007 and 009 and that did not match an article title. For 17 the answer is known: the registry found them through synonyms; in the probe the synonym is hidden. For 6 there is no answer. For them one more method is added — **among the neighbours**: search only among the knowledge items linked by a link to the knowledge in whose card or route the name appeared.

## What turned out

### Words against a model

The right knowledge in the top five, all 3000 names:

| Group | By spelling | By words of the text | Both without a model | Small model | Large model | Words + small |
|---|---|---|---|---|---|---|
| Spelling | 97.6% | 85.3% | 98.9% | 95.7% | 89.9% | 99.8% |
| Part of the words | 59.0% | 47.4% | 78.2% | 66.8% | 64.3% | 90.8% |
| Other words | 26.0% | 12.8% | 33.9% | 45.0% | 41.0% | 63.4% |
| **All** | | | **80.2%** | **78.6%** | **73.8%** | **89.8%** |

The slice "a Russian title, not a person", 855 names:

| Group | Both without a model | Small model | Large model | Words + small |
|---|---|---|---|---|
| Spelling (354) | 96.0% | 93.8% | 85.0% | 99.2% |
| Part of the words (313) | 73.2% | 73.5% | 70.6% | 88.5% |
| Other words (188) | 52.1% | 25.5% | 21.3% | 56.9% |

"Both without a model" and "Words + small" are two or three top fives side by side: the right knowledge is in at least one.

- **Words and the model find different things.** Only the model found 289 names out of 3000, only words found 337, nobody found 305.
- **The model wins on names of people and titles not in Cyrillic:** in the group "other words" — 53% against 27% for words. On Russian titles of non-people in the same group it is twice as weak as words.
- Why words find "entirely different words": an article usually has several synonyms, and the hidden name resembles a neighbouring synonym; the second name often stands in the first paragraph.
- **Where the model clearly helps** is the group "part of the words": plus 12–15 points to words.
- **The large model is weaker than the small one** in all groups. On a sample of 100 thousand knowledge items it gave 87%; on the whole database, where there are 18 times more rivals, 74%.

### Real cases

17 names with a known answer. At which place the right knowledge is:

| Method | First place | In the top five | In the top ten |
|---|---|---|---|
| By spelling, whole database | 9 | 12 | 14 |
| By words of the text, whole database | 5 | 9 | 11 |
| Small model, whole database | 10 | 12 | 14 |
| Large model, whole database | 9 | 14 | 15 |
| By spelling, among neighbours | 11 | 14 | 14 |
| Small model, among neighbours | 13 | 15 | 15 |
| Large model, among neighbours | 12 | 14 | 15 |

- **Without a model, with two lists** — by spelling among the neighbours and over the whole database — the right knowledge is in the top five for 15 of 17. With the lists of one model added, for 16; of both, for 17.
- Not found without a model: "Византийская империя" (Byzantine Empire) → "Византия" (Byzantium) and "Устойчивость по Ляпунову" (Lyapunov stability) → "Устойчивость (динамические системы)" (Stability (dynamical systems)).
- **Neighbours fail when there are few.** "Рифмованная проза" (Rhymed prose) has 14 neighbours, and "Свободный стих" (Free verse) is not among them; search over the whole database finds it first.

6 names without an answer — what was found:

| What the AI named | Suitable knowledge in the database | Who found it |
|---|---|---|
| "Приливное замедление" (Tidal deceleration) | "Приливное ускорение" (Tidal acceleration) | spelling — 1st place; small model — 3rd |
| "Терция" (Third) (disambiguation) | "Терция (интервал)" (Third (interval)) | neighbours — 1st place by all methods |
| "Силлабо-тоническая система стихосложения" (Syllabo-tonic system of versification) | "Силлабо-тоническое стихосложение" (Syllabo-tonic versification) | spelling and both models — 1st place |
| "Восприятие музыки" (Music perception) | "Музыкальная психология" (Music psychology) | spelling — 2nd place; small model — nothing similar |
| "Рассудочная деятельность животных" (Rational activity of animals) | "Интеллект животных" (Animal intelligence) | large model — 1st place; spelling among neighbours — 3rd |
| "Вращение Луны" (Rotation of the Moon) | no suitable one | all methods returned five unrelated knowledge items |

- In five cases out of six, search without a model puts the suitable knowledge in the top three.
- **The author judged four cases** (discussion 2, §39): "Приливное замедление" and "Приливное ускорение" are one knowledge item; "Восприятие музыки" and "Музыкальная психология" are different, but they must be linked; about "Интеллект животных" the author is not sure; "Вращение Луны" should be created as a new knowledge item.
- The conclusion from these answers: finding a candidate is half the job. The other half is to decide whether it is the same knowledge, a close one or an unrelated one. None of the search methods does this.

### The index for vectors loses answers

Exact search over 1.85 M vectors takes 0.7 seconds for the small model and 4.2 seconds for the large one. To search in milliseconds, `pgvector` builds an index. With default settings it returned something other than exact search:

| Model | How many candidates to scan | Share of the exact answer | Time |
|---|---|---|---|
| Small | 100 (default 40) | 71% | 3 ms |
| Small | 400 | 89% | 9 ms |
| Large | 100 | 65% | — |
| Large | 1000 | 91% | — |

- Through the index the small model found 59% instead of 79%, the large one 50% instead of 74%. From these numbers the assistant first told the author that the model is weaker than words and that the large model "sags" on the whole database. Both conclusions were a measurement error.
- How the error was found: the large model on the whole database looked worse than on the sample, more than the size explains. The check showed that the vectors are the same, and the index returns two thirds of the answer.
- A second error of the same kind: the small model on the sample also went through the index. Its numbers on the sample are thrown out.
- Exact search was verified: its answer over the whole database matched the answer over the sample in 3920 places out of 3922.
- Why the index loses so much is not established. The time of the large model through the index is not given in the table: it was measured while the processor was busy with another calculation.

### Cost

| What | Without a model | Small model | Large model |
|---|---|---|---|
| What to download | nothing | a 3.0 GB service image, the model, the extension | the same, the model is larger |
| Preparation | indexes of titles and words — a minute | vectors — 21 minutes on the graphics card | vectors — 52 minutes |
| Space in the database | titles 0.8 GB, word index 0.3 GB | 2.9 GB + index 3.6 GB | 4.8 GB + index 4.8 GB |
| Build the index | — | 18 minutes | 22 minutes |
| One search | by spelling — 91 ms, every twentieth takes longer than 0.7 s; by words of the text — 6 ms | the name's vector — 9 ms; search — 0.7 s exact or milliseconds through the lossy index | exact — 4.2 s |
| What runs all the time | only the database | the database and a service with the model on the graphics card | the same |

The schema of the probe takes 19 GB of the 25 GB of the whole database.

## What the probe did not show

- **Redirects are not names from the AI.** The set has many swaps of first name and surname and foreign spellings. The slice "a Russian title, not a person" is closer, but it is also not what the AI writes.
- **There are 23 real cases,** and they are taken from two probes. On such a number the large model looks better than the small one; on 3000 redirects, worse. What of this holds for names from the AI is unknown.
- **The AI as a judge was not tested:** how often it correctly decides "the same, close or new" from a list of candidates.
- **How to merge the lists.** "Words + model" in the tables is three top fives side by side, that is, up to fifteen candidates, not one top five.
- The index setting at build time and the cause of the losses. Only the setting at search time was checked.
- Other models and other text for the vector: only the title, the title with synonyms.
- The time of search among neighbours.
- Choosing from the variants of a disambiguation page: one case, "Терция" (Third).
- Whether words can be brought closer to the model in the group "part of the words" without a model.

## What follows

The assistant's hypotheses.

- **Version 1 reconciles names without a model.** A model is a known improvement for later: plus 10 points for a service on the graphics card, 3–7 GB in the database and an index that has to be tuned and checked. Come back to it if there turn out to be many duplicate knowledge items.
- **If a model is needed, the small one.** The large one is twice as expensive and not better on this task.
- **Neighbours first, then the whole database.** Candidates are collected from two lists by spelling: among the neighbours and over the whole database.
- **Search by spelling is slow for a frequent query:** 91 ms, sometimes more than a second. It is needed only for names not found exactly — in probes 007 and 009 these are 7 names out of 106: 3 of 70 links and 4 of 36 route steps.
- **Comparison by meaning remains part of knowledge identity** (the author's decision, 30 November), but in version 1 it is done by the AI from a list of candidates, not by vectors.

### The reconciliation rule

By the author's decision, reconciliation must not wait for the author's participation (§39). The proposal:

1. **Exact title** — as now: a title or synonym, ignoring case and the letter "ё".
2. **Not found or ambiguous** — the database collects up to ten candidates: by spelling among the neighbours, by spelling over the whole database, the variants of a disambiguation page.
3. **One short request to the AI:** the name, where it comes from, the candidates with their first paragraphs. The answer is one of three: this is the same knowledge as candidate N; this is a different knowledge, close to candidate N; there is no suitable one.
4. **The same** — the AI's name is recorded as a synonym. **Close** — a new knowledge item is created with the mark "no Wikipedia article" and a link to the candidate. **No suitable one** — a new knowledge item is created.
5. **Nobody asks the author.** Every decision of the AI is recorded in a reconciliation row: what it named, what it chose from, what it decided. The records can be viewed, but this is not a required step.

What is not tested in the rule: step 3. Its cost is one short request for 5–10% of names.

**Decision (discussion 2, §41):** the author entrusted the choice to the assistant — «сам реши» (decide yourself). The assistant adopts the rule with the addition from probe 012: in step 2 the knowledge items that article links call by this name come first, ordered by frequency. The author can cancel it.
