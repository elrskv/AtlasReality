# Probe 024 — map of meaning

- **Date:** 9 December 2026
- **Status:** the half "next topics without the AI" is done; the half "where a star sits by meaning" waits for the author's permission to install the Python packages `numpy` and `umap-learn`. The conclusions are hypotheses.
- **Question:** where does a meaning model give the atlas a lot; can neighbours by meaning replace or add to the ways the AI chooses, and can the place of a star mean anything?
- **Russian version:** [`024-map-of-meaning.ru.md`](024-map-of-meaning.ru.md)

The basis is the author's question "if the AI does not help much, what is the point of it?" and the [analysis](../analysis/meaning-models-where-they-help.en.md). The author said "as you like" (§106); the assistant chose both halves in one probe. The vectors come from probe 011: the small model `multilingual-e5-small` (384 numbers) and the large model `USER-bge-m3` (1024 numbers). They were computed for 1,849,217 knowledge items from the text "name. first paragraph" and live in the stopped container `atlas-pg-probe`. The probe only reads them and does not touch the working database.

## The answer in short

- **Neighbours by meaning without a link do not replace the AI's choice.** On the 60 knowledge items of probe 018 they were judged blind next to the AI's choice. The judge considered 75% of the AI's ways a good next step, and only 14% of the neighbours from the large model (12% from the small one).
- **Neighbours by meaning are mostly "one more of the same".** The judge called half of them a dull step: other tributaries of the same river, similar drugs, similar people. Another third is connected to the source knowledge only by the sound of the name: "Mykolaiv" (Николаев) → "Nikolayevsk" (Николаевск), "Shambhala" (Шамбала) → "Sambhal" (Самбхал). The model looks at the name and the first paragraph, and the name weighs a lot in them.
- **Sometimes something turns up that is not among the article's links.** For half of the knowledge items (31 of 60) at least one good neighbour was found that the article does not link to. Examples: "Chinese yuan" (Китайский юань) → "Digital yuan" (Цифровой юань), "Social Darwinism" (Социальный дарвинизм) → "Nazism and Darwinism" (Нацизм и дарвинизм), "Manchus" (Маньчжуры) → "Manchu shamanism" (Маньчжурский шаманизм). On average 0.8 such neighbours per knowledge item.
- **As a signal for the order of ways, meaning helps a little.** The AI's choice is told apart from the other links by meaning: the chosen link is closer in meaning than a non-chosen one in 77% of pairs. But this signal largely repeats reader transitions and mutual links.
  - Meaning alone orders worse than the rule of probe 018: 44–47% against 57%.
  - Together with the signals of the rule (fit, checked on held-out items), 58% → 61–62%; "the first way is the AI's choice" 67% → 73%.

## What it means for the atlas (assistant's hypotheses)

1. **Next topics without the AI do not work in this form.** The nearest neighbours by meaning give "more of the same", not "where to go next". Without the AI judge they are worse than the links of the article.
2. **But they work as a fallback pool for the AI.** When the AI writes a card, five neighbours by meaning without a link can be added to the article's links: the AI will drop the dull ones and take finds like "Digital yuan". This is cheap (the search takes seconds) and needs no new data. To be checked on cards, not here.
3. **Meaning can be added to the order of ways before the card, but the gain is small** (3–4 points on 60 knowledge items — at the edge of noise). It is not worth separate work until there is a trace of the author's own choices to measure against.
4. **It looks as if the model sees the name, not the meaning of the article.** Vectors over the full article text and a newer model will probably give fewer neighbours "by sound". This is step 5 of the analysis; it is needed for the map of meaning too.

## How it was measured

**The order of ways.** The 60 knowledge items of probe 018 and their 5,723 candidates, which are article links. The reference is the AI's choice: seven candidates per knowledge item, made by Sonnet helpers in probe 018. For each pair "knowledge — candidate" the closeness of vectors (cosine) was computed with both models. The same four numbers as in probe 018 were measured, with the same code.

| Order | Of the first three, chosen by the AI | At least one of three | The first is chosen | Of the seven chosen, in the first twelve |
|---|---|---|---|---|
| service of probe 017 | 51% | 90% | 57% | 54% |
| rule of probe 018 (`draft.first_ways`) | 57% | 90% | 62% | 54% |
| meaning only, small model | 47% | 85% | 53% | 46% |
| meaning only, large model | 44% | 80% | 58% | 45% |
| rule + 10 × large-model meaning | 55% | 88% | 62% | 55% |
| fit: rule signals and kind, on held-out items | 58% | 90% | 67% | 57% |
| fit: + small model, on held-out items | 61% | 93% | 73% | 58% |
| fit: + large model, on held-out items | 62% | 92% | 63% | 59% |

The fit is the logistic regression of probe 018: the weights are fitted on 50 knowledge items and checked on the other ten, six times round.

**Neighbours without a link.** For each of the 60 knowledge items, 40 nearest knowledge items over the whole base were found with both models, by exact search. Of the nearest ten, 26% are already links of the article. The first five neighbours of each model that the article does not link to were taken. Next to them were the seven ways chosen by the AI. In all, 893 ways, shuffled so that the judge cannot see where a way comes from.

The judges were four Sonnet helpers, 15 knowledge items each. Each way received a score: 2 — one wants to go further, 1 — related but dull ("one more of the same" or too general), 0 — not related, or related only by name. The prompt is [`judge_prompt.md`](../../prototype/tools/probe_meaning_map/judge_prompt.md).

| Source of the way | Ways | Average score | 2 | 1 | 0 |
|---|---|---|---|---|---|
| AI's choice among the links | 420 | 1.74 | 75% | 24% | 1% |
| meaning, large model, no link | 300 | 0.85 | 14% | 57% | 29% |
| meaning, small model, no link | 300 | 0.76 | 12% | 51% | 36% |
| found by both models | 127 | 1.07 | 22% | 63% | 15% |

**What the probe did not account for.** The judge and the AI that chose the ways are the same model (Sonnet): the judge may be more lenient towards the AI's choice. The gap of 75% against 14% is too large to be explained by this. The author's opinion is not here: the real measure is where he would go himself.

## The place of a star by meaning — not done

Reducing 384 or 1024 numbers to three coordinates (UMAP) is impossible without the packages `numpy` and `umap-learn`, and they are not on the PC. Permission from the author for them was requested on 9 December through the session "Development management". Next, per the analysis plan: a sample of about 100 thousand knowledge items — the author's sky stars and their neighbours; the sky of probe 021 on these coordinates; the author looks at it with his own eyes.

The finding of this half of the probe also concerns the map: if the model's neighbours by meaning are often neighbours by name, then "Mykolaiv" and "Nikolayevsk" will also sit next to each other on the map. The map should be built at once on the current vectors and on vectors over the article text.

## Files

- Code: [`prototype/tools/probe_meaning_map/`](../../prototype/tools/probe_meaning_map/) — `measure_sim.py` (order of ways; it takes the code of probe 018), `judge_prompt.md`, `score_judge.py`.
- Data (outside git): `data\probe_meaning_map\` — `cand_sim.tsv` (closeness of candidates), `nearest.tsv` (40 neighbours from both models), `articles.tsv`, `judge\` (the judges' inputs, their scores and the key `key.json`).
- Search for neighbours over the whole base: 60 knowledge items in one pass by exact search without an index, both models together — about 20 minutes in the container.
