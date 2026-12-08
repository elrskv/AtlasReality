# Probe 015 — a playable concept: the sky, expeditions, the ways on from a star

- **Date:** 8 December 2026
- **Status:** closed; the author accepted the design of version 3 for version 1 of the product (discussion 2, §47)
- **Question:** how does a person find their way in the atlas, and how does it look if it is made as a game and not as a page?
- **Russian version:** [015-game-concept.ru.md](015-game-concept.ru.md)

The author's request (discussion 2, §43–44): draw design concepts; "I need a beautiful, convenient game"; "I am building a 3D game, I need game design". The analysis and the proposal: [`concept/design-01-game-design.en.md`](../concept/design-01-game-design.en.md).

![Version 2 on a phone screen: the sky, a star with three ways on, the card in a window](img/015-version-2.png)

## What was done

A playable slice of the game on real data from the database. Published at https://claude.ai/artifact/1XqbS2E1BbyPH9n9nzva1Z (a private page; it opens on a phone).

Locally, from the repository root:

```
python -m http.server 8765 --directory prototype
```

then open `http://localhost:8765/design/index.html`.

The code is one-off:

- `prototype/design/index.html` — the page, 769 lines, three.js r128.
- `prototype/design/seed.json` — the data, 557 KB. Built by `prototype/tools/probe_design/export_seed.py` from the database `atlas_probe` (read only).
- `prototype/design/links.json` — cards and links written by the AI for the concept.

## Version 1 and the author's verdict

Version 1: a sky of six expeditions, entering a star, doors laid out by a compass of the six families of links, fog, three styles to choose from, the card in a bottom console.

![Version 1: three styles](img/015-three-styles.png)

The author (discussion 2, §45):

| Remark | What it means |
|---|---|
| "the card always at the bottom is inconvenient" | The card is a modal window on a double or a long press. The star responds to actions |
| "a way to go back" | Going back is needed |
| the graphics are ugly | The look of version 1 is not good enough |
| "my eyes wander, the choice paralyses me" | Show links gradually. The author's idea: two modes, "explorer" and "atlas" |
| the style | "Cosmos". "Atlas" and "Console" are rejected |
| game mechanics | Not coming back for now: only beauty and convenience at this point |

## Version 2

What changed.

**The screen.** No permanent console. What stays over the sky: a thin line at the top, the name under the current star, one main button at the bottom.

**The card.** A modal window. It opens:

- on a double tap on a star;
- on a long press (about half a second; a ring closes around the star);
- on the right mouse button or the Enter key;
- with the "Read" button under the name.

A long press on another star shows its card without flying there; the window has a "Fly here" button.

**Back.** The button at the top left and the Esc key return to where the player has just been: the previous star, the constellation, the sky.

**Less choice.** Two modes, the switch is at the top right.

| Mode | What is seen at a star |
|---|---|
| Explorer (the default) | three ways on and the next step of the route. The "Other ways" button pages through them by three |
| Atlas | all AI-chosen links at once, on a compass of the six families, and the fog with the number of the rest |

Which three ways come first is the assistant's choice for the concept: one from each family in turn, in the order the AI gave; the visited ones go last. It is not a product rule.

**Graphics.** One style — cosmos.

- Glow is made by post-processing the frame, not by painted spots.
- The far sky: the band of a galaxy, clouds of gas, dark lanes of dust. Painted by the program once at start.
- A star is a ball of boiling plasma in a corona with rays. Its colour follows how general the knowledge is: from orange to blue.
- The thread to the next step of the route carries a running light.
- Dust between the stars gives a sense of depth in flight.
- Feedback: a ring from a tap, a highlight of the star under the mouse, a flare on arrival.

No outside pictures, models or textures: everything is drawn by code.

## Version 3

The author's remarks on version 2 (discussion 2, §46): show the names of links only when the cursor is over them, except for the current star; the cursor has to be designed. The author said nothing about the picture and the convenience of version 2 as a whole.

![Version 3: the reticle cursor closed on a way, a plate with the name and the kind of the link next to it](img/015-version-3.png)

**Names on hover.** At a star only the star itself is labelled. The name of a way or of a neighbouring star appears when the cursor is over it: a plate with the name and the kind of the link in the colour of its family. On the sky and in a constellation the labels stay — the assistant's reading: there are few names there, and without them it is unclear where to fly.

**Phone.** There is no cursor. The first tap on a way shows its name, the second one flies; a tap on empty space removes the name. This is the assistant's choice.

**The cursor.** The system arrow is hidden; the game has a cursor of its own — a thin ring with a dot.

| Where the cursor is | How it looks |
|---|---|
| over the empty sky | a small ring with a dot |
| over a star or a way | the ring jumps to the target and opens around it as a reticle of four arcs; the colour follows the family of the link; it turns slowly. The diameter follows the size of the target on the screen, but is never under 30 pixels (§48) |
| over a button | the ring shrinks and turns warm, the button lights up |
| while the sky is being turned | the ring shrinks into a filled dot |
| on a press | the ring shrinks a little |

The look of the cursor is the assistant's choice, a hypothesis.

## What is real and what was written for the concept

| What | Where from |
|---|---|
| 6 questions, answers, routes (35 knowledge items) | the author's layer of the database, probe 009 |
| 10 cards and 76 links with kinds | the author's layer, probe 007 |
| Number of links of a knowledge, lead paragraphs, candidate links | the draft in the database: 559 knowledge items with data, 2,482 more titles beyond the edge |
| Cards and links of the 34 knowledge items of the routes | the AI (Sonnet) for the concept: it chose among 40 candidates of the article, as in probe 007. Not written to the database, checked by nobody |
| The measure of generality (number of incoming links) | the database, no AI |
| The rule of three ways, the rule for placing stars, the look | the assistant's choice — hypotheses |

## What was checked

- A phone-size screen (390×780) and a wide screen, in Chrome on this PC.
- Double tap, long press, right button, "Back", "Other ways", both modes, a flight off the route and the return.
- Version 3: the cursor and the name plates with a mouse in both modes; two taps on a way — on a phone-size screen, with simulated touch events.
- **Not checked on a real phone:** neither finger gestures nor speed. The glow and the sky load a phone's graphics chip more than version 1 did.

## What the probe does not show

- No generation: a question cannot be typed, cards are not written on the fly. Beyond the edge of the data a star lights up but is empty.
- No bridges between constellations: the six routes share no knowledge.
- A knowledge with a hundred AI-chosen links is not shown.
- No sound.
- Hundreds of stars on the sky are not tested: the concept has tens.

## What comes next

The author on version 3 (discussion 2, §47): "UI/UX is all fine for now. The graphics — there is certainly room to grow. For version 1 I okay the design."

- The design of the concept is the basis of the look of version 1. The probe is closed.
- The graphics do not hold version 1 back; the author did not name what to grow in them.
- The next step for the look is moving the sky into the application, stage 6 of the roadmap.
- The author's question stays open: which links to show first when they are shown three at a time (§45).
