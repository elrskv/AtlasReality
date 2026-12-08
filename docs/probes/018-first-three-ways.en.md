# Probe 018 — which three ways to show first

- **Date:** 8 December 2026
- **Status:** done; the rule is chosen by the assistant (rules of this level — discussion 2, §41), the author can cancel it
- **Question:** which ways to show first from a star while the AI has not yet written its card, and does the kind of a knowledge help here?
- **Russian version:** [`018-first-three-ways.ru.md`](018-first-three-ways.ru.md)

An open design question of the author (§45): which links to show first when they are shown three at a time. The author decided that the AI writes the card on a button (§53). So before the button is pressed a star has only candidates — the links of the article, from a dozen to thousands. The service of probe 017 already orders them by weight. The probe checks that order and what the kind of a knowledge from probe 016 adds to it.

## The answer in short

- **The present order of the service is already decent.** 51% of the first three ways are those the AI would choose; 90% of the stars have at least one such way. With a random order it is 11% and 27%.
- **The kind of a knowledge adds a little: 51% → 57%.** On 60 knowledge items this is at the edge of noise. The three became better for 12 items, worse for 5, and did not change for 43.
- **The whole gain is at stars that are not concepts:** for people, places and works 51% → 61%; for concepts 50% → 52%.
- **What the kind does:** it lowers places and overviews, lowers people a little, raises natural objects and concepts a little. The AI chooses a place half as often as the rest, an overview five times less often.
- **The main signals are not the kind.** Reader transitions, a link back and a link in the first paragraph: each raises the chance two to four times.
- **Variety by kind should not be forced.** The rule "no more than one knowledge of each kind in the three" drops the match from 57% to 44%.
- **The rule is in the database as one function:** `draft.first_ways(knowledge, how many)`. For "Roman Empire" (366 candidates) it takes 1.7 ms, for "Russia" (1,997) 10 ms.

## The rule

The weight of a candidate is a sum:

| Signal | Weight | In the service now |
|---|---|---|
| the target article links back | +3 | +3 |
| the link is in the first paragraph | +3 | +2 |
| the link is in the body | +1 | +1 |
| the link is in an infobox or a template | 0 | +0.5 |
| reader transitions per month | ln(1 + transitions) | the same |
| the target is a place | −2 | — |
| the target is an overview | −3 | — |
| the target is a person | −1 | — |
| the target is a natural object | +1 | — |
| the target is a concept | +0.5 | — |
| the target is a service page | not shown | shown |

The candidates with the largest weight go first. The weights are the rounded result of fitting to the choice of the AI on 60 knowledge items.

### What comes out

| Star | The first ways by the rule |
|---|---|
| Renaissance | Modern era; Middle Ages; Northern Renaissance; Proto-Renaissance |
| Quantum mechanics | Subatomic particle; Quantum physics; Quantum information science; Wave function |
| Roman Empire | Principate; Western Roman Empire; Byzantium; Augustus |
| Albert Einstein | Theory of relativity; Special relativity; General relativity; Mass–energy equivalence |
| Photosynthesis | Chlorophyll; Archaea; Organic matter; Bacteriochlorophylls |
| Black hole | M 87 (galaxy); Supermassive black hole; GW170817; Event horizon |

Where the rule helped and where it hurt (bold is what the AI chose):

| Star | The service now | By the rule |
|---|---|---|
| Inna Makarova (actress) | Natalya Bondarchuk; Mikhail Perelman; Ivan Burlyaev | **The Girls (film)**; **The Young Guard (film)**; **The Height (film, 1957)** |
| The Walking Dead: Dead City | Lauren Cohan; Željko Ivanek; Jeffrey Dean Morgan | **The Walking Dead (franchise)**; **Negan**; Lauren Cohan |
| Malay language | **Malaysia**; Brunei; **Jawi** | **Jawi**; **Austronesian languages**; **Malayo-Polynesian languages** |
| Szlachta | **Polish–Lithuanian Commonwealth**; **Golden Liberty**; Grand Duchy of Lithuania | **Golden Liberty**; **Nobility**; **Union of Lublin** |
| Behaviorism | **B. F. Skinner**; **Ivan Pavlov**; **John B. Watson** | Applied behavior analysis; **B. F. Skinner**; **Reinforcement (psychology)** |
| Yenisei Kyrgyz | **Kyrgyz Khaganate**; Fuyu Kyrgyz; Khongorai | Fuyu Kyrgyz; Kyrgyz people; **Old Kyrgyz language** |

For the actress three of her films replace three relatives. For "Behaviorism" the rule is worse: the three founders are exactly what should be shown, and the rule lowers people.

## The measurement

**The set.** 60 well-known knowledge items with 30 to 250 candidates: 30 concepts, 8 natural objects, 6 people and 6 places, 4 events, 3 organizations and 3 works. "Well-known" means among the three thousand most visited of their kind. 5,723 candidates in all.

**The reference.** For every knowledge item the AI chose seven candidates — "where it is most interesting to go next". It is the same choice it makes when writing a card. The candidates were given in no order. Four Sonnet helpers inside the session did the choosing, the instruction is `pick_prompt.md`. 420 of 5,723 were chosen, that is 7.3%.

**What raises the chance to be chosen:**

| Signal | Candidates | Chosen | Times the average |
|---|---|---|---|
| the link is in the first paragraph | 698 | 23.1% | 3.1 |
| the link is in the body | 4,559 | 5.2% | 0.7 |
| the link is in an infobox or a template | 466 | 4.5% | 0.6 |
| the target links back | 1,861 | 15.0% | 2.1 |
| it does not | 3,862 | 3.6% | 0.5 |
| fewer than ten transitions | 3,874 | 2.9% | 0.4 |
| 10–99 transitions | 1,527 | 13.9% | 1.9 |
| 100 and more | 322 | 29.2% | 4.0 |
| 10,000+ articles link to the target | 222 | 3.2% | 0.4 |

**The kind of the target:**

| Kind of the target | Candidates | Chosen | Times the average |
|---|---|---|---|
| concept | 1,760 | 9.0% | 1.2 |
| place | 1,061 | 3.9% | 0.5 |
| person | 999 | 6.2% | 0.9 |
| natural object | 593 | 8.4% | 1.2 |
| organization | 445 | 7.2% | 1.0 |
| event | 266 | 9.4% | 1.3 |
| work | 255 | 10.6% | 1.4 |
| artifact | 158 | 7.6% | 1.0 |
| overview | 64 | 1.6% | 0.2 |

A target of the same kind as the star is chosen 1.35 times more often than the average. From a concept the AI goes to a concept (1.4 times the average), from a star of another kind to events and works (1.5–1.6 times).

**Ways of ordering:**

| Way | Of the first three, chosen by the AI | At least one of three | The first is chosen | Of the seven chosen, in the first twelve |
|---|---|---|---|---|
| random order | 11% | 27% | 10% | 16% |
| only the link back | 29% | 60% | 25% | 45% |
| only the place of the link | 23% | 47% | 22% | 37% |
| only reader transitions | 47% | 82% | 53% | 51% |
| the service now | 51% | 90% | 57% | 54% |
| fitted without the kind, checked on held-out items | 54% | 85% | 72% | 55% |
| fitted with the kind, checked on held-out items | 58% | 90% | 67% | 57% |
| **the proposed rule** | **57%** | **90%** | **62%** | **54%** |
| the rule, at most two of one kind in the three | 52% | 87% | 62% | 54% |
| the rule, at most one of one kind in the three | 44% | 85% | 62% | 54% |

The fit is a logistic regression; "on held-out items" means the weights are fitted on 50 knowledge items and checked on the other ten, six times round. The honest price of the kind is the difference between those two rows: 54% → 58%. The proposed rule is the same weights rounded; its 57% is taken on the same items it was rounded on and is therefore slightly optimistic.

By stars:

| Stars | The service now | The rule |
|---|---|---|
| concepts (30) | 50% | 52% |
| other kinds (30) | 51% | 61% |

## What was done

Code: `prototype/tools/probe_ways/`, the output of the calculations is in `out/` next to it. Data: database `atlas_probe`, schema `probe_ways` (124 MB); working files are in `data\probe_ways\`. The function `draft.first_ways` was added to schema `draft`; the data in `draft` and `atlas` was not changed. On the author's word ("wire the rule in here") the service of probe 017 calls this function instead of its own query: a one-line change in `Queries.cs`.

| Step | What | Time |
|---|---|---|
| 1 | `prepare.sql`: the weight of every knowledge as a target, the 60 items of the set, their candidates with signals | 13 s |
| 2 | The choice of the AI: four Sonnet helpers, 15 items each | about 20 s each |
| 3 | `measure.py`: what raises the chance, the comparison of ways, the first three for every item | half a minute |
| 4 | `first_ways.sql`: the rule as a function in the database; its threes match the calculation for all 60 items | seconds |
| 5 | The service: the query for the twelve candidates is replaced with a call of the function (`prototype/service/Atlas.Service/Queries.cs`) | — |

## What the probe does not show

- **The author's taste.** The reference is the choice of Sonnet in one pass, not the author's. The probe measures how close a cheap order is to the choice of the AI, not how interesting it is.
- **Rare knowledge.** The set has only well-known items with 30–250 candidates. A knowledge with five candidates hardly has the question "which three"; the rule was not checked on knowledge with thousands of candidates.
- **The stability of the gain.** 60 items are 180 places in the threes; a difference of six points is about eleven places.
- **The three after the card.** Once the AI has written the card, the ways are its six to eight links with families. Which three of them go first the probe did not touch: in the concept it is one from each of different families, in the order of the AI.
- **Work inside the service through the author's eyes.** The service calls the function: checked with a second instance on a neighbouring port, whose answers matched the function for four stars. Nobody has looked at the new order in the sky. The service running at the author's picks the change up after a restart.

## What follows

The assistant's choice under its reading of §41; the author can cancel it.

1. **Before the card, the ways go by the rule above.** The service takes them by calling `draft.first_ways`.
2. **The kind of a knowledge is a correction in the order of ways, not its base.** The base is reader transitions, the link back and the first paragraph.
3. **Variety by kind is not forced in the three.**
4. **Service pages are not shown among the ways.**

Hypotheses for later:

- The weights of the kind depend on the kind of the star: from a person it is more interesting to go to works and events, from a concept to concepts. Such a table cannot be fitted on 60 items; it needs a hundred or two.
- When several hundred cards are written, the real choice of the AI from the database becomes the reference, and the weights can be recomputed without a separate probe.
- The true reference is where the author went: the trail of transitions.
