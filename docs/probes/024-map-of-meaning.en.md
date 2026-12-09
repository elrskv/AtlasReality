# Probe 024 — map of meaning

- **Date:** 9 December 2026
- **Status:** done; waits for the author's look at the map — `http://192.168.0.3:5084/meaning.html` (the `graphics` configuration, from the phone too). The conclusions are hypotheses.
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

- **The map of meaning holds districts, not streets.** 100 thousand knowledge items are reduced to three coordinates. Areas form islands by themselves: 81% of the nearest neighbours on the map share the same large area, for a random pair it is 15%. Of the ten nearest by meaning, only 13% stay next to each other on the map.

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

**What the probe did not account for.** The judge and the AI that chose the ways are the same model (Sonnet): the judge may be more lenient towards the AI's choice. The gap of 75% against 14% is too large to be explained by this. The author's opinion is not here: the real measure is where the author would go.

## The place of a star by meaning

The author allowed the packages `numpy` and `umap-learn` on 9 December (§107). The sample is 99,951 knowledge items: 100 thousand random ones from the whole base and 124 knowledge items of the author's layer (the stars of the author's questions and transitions). The vectors of the large model were reduced to three coordinates by UMAP in 2 minutes on the processor.

![Map of meaning: 100 thousand knowledge items, colour — large area, white — the author's stars](img/024-map.png)

- **Areas form islands by themselves.** The model knows nothing about areas, but for 81% of the nearest neighbours the points on the map share the same large area. In the original vectors it is also 81%, for a random pair 15%. The map keeps the large structure of meaning almost without loss (trustworthiness 0.96).
- **What is seen.** Places are large green star-shaped clusters. Art is pink threads. Society and history form an ochre core. Sciences are a dense whitish core in the middle — where most of the author's stars are too. Small islands far away are narrow topics, for example sport.
- **Nearest neighbours on the map are noisy.** Of the ten nearest by vector, only 13% stay next to each other on the map. Three numbers instead of 1024 keep the district but not the street.
  - Good neighbours: «Деньги» (Money) → «Денежная масса» (money supply), «Косвенный налог» (indirect tax); «Лад (музыка)» (musical mode) → «Рахманиновская гармония» (Rachmaninoff's harmony), «Равномерно темперированный строй» (equal temperament); «Цианобактерии» (Cyanobacteria) → «Хлоропласты» (Chloroplasts); «Октябрьская революция» (October Revolution) → «Восстание декабристов» (Decembrist revolt); «Пифагор» (Pythagoras) → other ancient philosophers.
  - Poor neighbours: «Демон Максвелла» (Maxwell's demon) → Japanese comics; «Россия» (Russia) → postage stamps and a mint; «Второе начало термодинамики» (Second law of thermodynamics) → scattered physics.

**What it means for the sky (the assistant's hypothesis).** The author postponed the rule for placing stars in the sky (decision of 30 November). The map of meaning gives the sky its basis for free: the area of a star, and so the nebula it stands in, is set by meaning and is almost always right. The exact place within the district is not set by meaning: links and ways between neighbours know more. The combination "district — by the map of meaning, place in the district — by links" suits the sky of probe 021. What to take from this is for the author to decide, once the map has been looked at.

**Not done.** The map on vectors over the full article text and on a newer model. A newer model is downloaded only with a separate permission from the author. The weakness of the current vectors — neighbours by the sound of the name — is probably on the map too.

**How to look.** The page `prototype/graphics/meaning.html` (launch: configuration `graphics`, port 5084): rotate with the mouse or a finger; hovering shows the name; a click on an area in the list leaves only that area. The map data (`public/meaning/`) is not in git: it has the names of the author's stars.

## Files

- Code: [`prototype/tools/probe_meaning_map/`](../../prototype/tools/probe_meaning_map/) — `measure_sim.py` (order of ways; it takes the code of probe 018), `judge_prompt.md`, `score_judge.py`, `make_map.py` (the map and its measurements; the packages are installed for the user, so the run is `python -E -P`, without `-I`). The map's page — [`prototype/graphics/meaning.html`](../../prototype/graphics/meaning.html) and `src/meaning.ts`.
- Data (outside git): `data\probe_meaning_map\` — `cand_sim.tsv` (closeness of candidates), `nearest.tsv` (40 neighbours from both models), `articles.tsv`, `judge\` (the judges' inputs, their scores and the key `key.json`), `sample_big.tsv` (sample with vectors, 1.3 GB), `map.bin` and `map.json` (the map; their copy is in `prototype/graphics/public/meaning/`).
- Search for neighbours over the whole base: 60 knowledge items in one pass by exact search without an index, both models together — about 20 minutes in the container.
