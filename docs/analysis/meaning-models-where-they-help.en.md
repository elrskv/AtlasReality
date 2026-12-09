# Models of meaning: why they gave so little, and where they will give a lot

- **Date:** 9 December 2026
- **Status:** analysis requested by the author; everything below is the assistant's hypotheses, except the numbers from the database and probes
- **Russian version:** [`meaning-models-where-they-help.ru.md`](meaning-models-where-they-help.ru.md)
- **Basis:** the author's words of 9 December: "I need a substantial result… understand why it is so little. Maybe the graphics card just lacks power? If AI does not help much, what is the point of it?" («мне нужен существенный результат… понять почему так мало. может просто мощности видеокарты не хватает? ИИ если существенно не помогает, то какой в нем смысл?»)

This is about models of meaning: the ones that turn text into a vector (probe 011: `multilingual-e5-small` and `USER-bge-m3` in the `atlas-embed` containers). Claude, which writes routes and cards, is another model and the product's engine; it is mentioned in one line below.

## Short answer

- **The graphics card is not the cause.** It computes vectors for the whole base (1.85 million knowledge items) in 21 minutes with the small model and in 52 minutes with the big one. The big model found fewer than the small one (74% against 79%). The limit is not the size of the model.
- **The model was put to a task that is almost solved without it.** In your questions and cards, AI named 138 knowledge items. 126 were found by exact name, 8 by synonyms, 1 was ambiguous, and 3 were entered as new. The model is needed for only 4 of the 138 names, which is 3%. Even a perfect model gives only 2–3 percent more here.
- **"80 against 79" are the numbers of a hard artificial set.** Probe 011 hid Wikipedia redirects. Two thirds of them are people's names and titles not in Cyrillic. Names that AI gives do not look like that. On names of the same knowledge items, word search finds 93% (probe 012).
- **A substantial result may come from a model of meaning elsewhere**, where nothing works without it: a map of the sky by meaning, and next topics without a call to AI. This is the proposal below.

## Why the model is weak at matching

1. **The task is a needle in a haystack.** One knowledge item must land in the top five out of 1.85 million. Each item has dozens of neighbours with similar meaning. "Приливное ускорение" and "Приливное замедление" (tidal acceleration and tidal deceleration) are almost the same for the model, but for matching they are different answers.
2. **A short name against a paragraph.** The query is two or three words, while the vector of a knowledge item is built from "name. first paragraph". The name drowns in the paragraph.
3. **The model does not know what is not in the text.** "УрФУ" (the abbreviation of the Ural Federal University) and "Бувресс, Жак" (Bouvresse, Jacques) are spellings and abbreviations. Search by letters catches them better, and it already exists.
4. **The model cannot say "there is no such thing".** It always returns five similar items. Only AI can decide "the same, close, or new".

## Where meaning models will give a lot

Two pains of the author drive this: writing a query to the chat again and again, and monotony (discussion 2).

| What | What is missing without a model | How to check |
|---|---|---|
| **Map of meaning.** Vectors of knowledge items are reduced to three coordinates: items close in meaning stand near each other, and areas form nebulae by themselves | Now the sky places stars by question and knowledge number, so the place of a star means nothing. The author has not yet set the rule for placing stars (decision of 30 November) | By eye on the sky: are areas and neighbours visible? |
| **Next topics without a call to AI.** Neighbours by meaning that the article does not link to: instant, without the subscription limit, for any of the 2 million knowledge items | Now paths are only the article's links (before a card) and links that AI wrote (after a card) | Blind comparison with AI's choice, as in probe 018 |
| **Search by description.** "The phenomenon when sound changes as you move" → "Doppler effect" | Word search finds only the words that match | A set of descriptions and the share of hits |
| The rest of matching: the model gives candidates, AI chooses | — | 2–3 percent more; not worth a separate probe |

The map of meaning also answers your question "are we turning the data into a coordinate system?" («мы переводим данные в координатную систему?»). Now we are not. With a model we would be: each knowledge item gets a place in the space of meaning, and the base can search for "what is nearby".

## What changes in the method

- **Vectors of the small model are already computed** for 1.85 million knowledge items: schema `probe_vec` in the stopped container `atlas-pg-probe`. The map and the neighbours can be tried without recomputing.
- **The model is chosen for the task.** For neighbourhood by meaning, the article's text matters, not the name. If the small model gives mush, there are newer models, and they fit on the RTX 3080: `multilingual-e5-large-instruct`, `bge-m3`, `Qwen3-Embedding` 0.6B and 4B. Recomputation takes one to two hours on the graphics card.
- **Three coordinates from 384 numbers** come from UMAP reduction. On 2 million points this takes tens of minutes on the CPU. For the probe, a sample of 100–200 thousand is enough.
- **AI remains the judge.** The model offers many candidates quickly and for free, and Claude chooses among them. This keeps the accuracy and saves the subscription limit.

## Proposal: probe 023 "map of meaning"

1. Start the stopped container with the vectors, read-only. The probe does not touch the working base.
2. Reduce the small model's vectors to three coordinates. The sample is the knowledge items already on your sky and their neighbours, about 100 thousand.
3. Show the sky of probe 021 on these coordinates: nebulae as large areas, and the stars of your questions in their places.
4. For the 60 knowledge items of probe 018, take the five nearest neighbours by meaning, without links between them. Compare them blind with AI's choice.
5. If the small model gives mush, recompute with one newer model and repeat steps 2–4.

The cost is one day of the assistant's work and one to two hours of the graphics card. The Claude subscription is barely spent. You will see two things: a sky where the place of a star means something, and a list of "neighbours by meaning" that can be compared with what AI proposes.

## Question for the author

Which direction should we try first: the map of meaning (the place of a star), next topics without AI, or both in one probe, as above?
