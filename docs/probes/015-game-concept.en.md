# Probe 015 — a playable concept: the sky, expeditions, the compass of links

- **Date:** 8 December 2026
- **Status:** open; awaits the author's impressions
- **Question:** how does a person find their way in the atlas, and how does it look if it is made as a game and not as a page? Which of three styles is the base?
- **Russian version:** [015-game-concept.ru.md](015-game-concept.ru.md)

The author's request (discussion 2, §43–44): draw design concepts; "I need a beautiful, convenient game"; "I am building a 3D game, I need game design". The analysis and the proposal: [`concept/design-01-game-design.en.md`](../concept/design-01-game-design.en.md).

![Three styles of the concept on a phone screen](img/015-three-styles.png)

## What was done

A playable slice of the game on real data from the database. Published at https://claude.ai/artifact/1XqbS2E1BbyPH9n9nzva1Z (a private page; it opens on a phone).

Locally, from the repository root:

```
python -m http.server 8765 --directory prototype
```

then open `http://localhost:8765/design/index.html`.

What it has:

- **Sky:** six expeditions — the six questions of probe 009. One is already walked, as an example.
- **Constellation:** the question, the answer, the steps of the route in order. The button at the bottom leads along the route.
- **Star:** the card of a knowledge; around it, doors laid out by a compass of the six families of links; further out, fog with the number of the remaining links.
- **Flight:** a tap on a door lights a new star in the direction its kind of link pointed to. The thread has the colour of the family.
- **Depth:** the more articles link to a knowledge, the closer it is to the centre of the sphere and the bigger it is.
- **Three styles** over the same structure: "Cosmos", "Atlas", "Console". The switch is at the top.
- Progress is remembered in the browser; "?" → "Start over" resets it.

The code is one-off:

- `prototype/design/index.html` — the page, 600 lines, three.js r128.
- `prototype/design/seed.json` — the data, 557 KB. Built by `prototype/tools/probe_design/export_seed.py` from the database `atlas_probe` (read only).
- `prototype/design/links.json` — cards and links written by the AI for the concept.

## What is real and what was written for the concept

| What | Where from |
|---|---|
| 6 questions, answers, routes (35 knowledge items) | the author's layer of the database, probe 009 |
| 10 cards and 76 links with kinds | the author's layer, probe 007 |
| Number of links of a knowledge, lead paragraphs, candidate links | the draft in the database: 559 knowledge items with data, 2,482 more titles beyond the edge |
| Cards and links of the 34 knowledge items of the routes | the AI (Sonnet) for the concept: it chose among 40 candidates of the article, as in probe 007. Not written to the database, checked by nobody |
| The measure of generality (number of incoming links) | the database, no AI |
| The layout of the compass, the rule for placing stars, the look | the assistant's choice — hypotheses |

## What is known before the author's impressions

- The page works on a phone-size screen and on a wide screen; checked in Chrome on this PC, not on a real phone.
- All 44 knowledge items with links have six to eight doors. On a phone screen not every door caption fits: the extra ones are hidden, the full list is in the console.
- The fog shows the scale honestly: "Roman Empire" has eight doors and "358 more".

## What the probe does not show

- No generation: a question cannot be typed, cards are not written on the fly. Beyond the edge of the data a star lights up but is empty.
- No bridges between constellations: the six routes share no knowledge.
- A knowledge with a hundred AI-chosen links is not shown.
- No sound.
- Hundreds of stars on the sky are not tested: the concept has tens.

## What comes next

It depends on the author. Three questions are at the end of the [proposal](../concept/design-01-game-design.en.md): the style, the layout of the compass, what "game" means for version 1.
