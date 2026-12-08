# The Atlas game: finding your way in it, and how it looks

- **Date:** 8 December 2026
- **Status:** the assistant's proposal. The author answered the three questions at the end on 8 December (§45); the document is corrected. **The author accepted the design of the concept for version 1** (§47): "UI/UX is all fine for now", the graphics have "room to grow". Everything here is a hypothesis **[H]**, except what is marked **[D]** (the author's decision)
- **Basis:** the author's request (discussion 2, §43–44): analyse how a person finds their way in such a system; "I need a beautiful, convenient game"; "I am building a 3D game, I need game design"
- **Try it:** a playable concept — https://claude.ai/artifact/1XqbS2E1BbyPH9n9nzva1Z (private), the record — [probe 015](../probes/015-game-concept.en.md)
- **Russian version:** [design-01-game-design.ru.md](design-01-game-design.ru.md) (the author reads and approves the Russian one)

![Version 2 of the concept on a phone screen: the sky, a star with three ways on, the card in a window](../probes/img/015-version-2.png)

## 1. What kind of game

The player is a traveller in a dark universe of knowledge. It is light only where the player has been. Every question is an expedition: the answer lands on the sky as a constellation that can be walked.

- The genre is exploration without failure. No enemies, timers or loot.
- One verb: fly to the next knowledge.
- The reward is a card that has been read and a new star on one's own sky.

It builds on the accepted proof of concept **[D]** (probe 003, version 9): entry by a question, the route as a constellation, a 3D sky, entering a knowledge.

## 2. Pillars

Five rules that settle any design dispute.

1. **A question lights the sky.** The game starts with a question, not with a menu or a world map **[D]**.
2. **Flight instead of pages.** There is one space: the camera flies closer. Only the card opens — as a window, when the player asks for it **[D]** (§45).
3. **Choice does not press.** Little is seen at a star: three ways on and the step of the route. The rest comes on request **[D]** (§45: "too much choice").
4. **Colour means something.** The colour of a link already tells what kind of link it is.
5. **The dark is honest.** The unknown is not hidden: the player can find out how much more there is.

## 3. Game loop

| Loop | Lasts | What happens |
|---|---|---|
| Short | a minute | star → one of three ways → flight → new star; the card when one wants to read |
| Middle | 5–15 minutes | an expedition: a question, a route of 5–7 stars, a count "3 of 6", an end |
| Long | weeks | the sky grows; constellations join through shared stars |

An expedition can be completed with one button, "next on the route". The player can turn aside at any moment; the button then calls back to the route.

## 4. How the player finds their way

Six questions a person asks on any map, and what the game answers with.

| The player's question | The answer in the game |
|---|---|
| Where am I? | The traveller spark at the current star; a line above the title: the step and the question |
| Where did I come from? | The thread behind |
| Where can I go? | Three ways around the star; separately, the next step of the route. The "Other ways" button shows the next three |
| How much more is there? | The counter on the "Other ways" button; in the card, "all ways and fog: 69 more" |
| How do I get back? | The "Back" button at the top left **[D]** (§45). Pull the camera away: star → constellation → sky |
| What have I already seen? | Lit means visited. A dim point means not yet. A solid line is walked, a dashed one is ahead |

## 5. Three camera distances

There are three levels, and they are the same scene at different distances.

- **Sky.** All expeditions. What is finished and what is started.
- **Constellation.** One question: the answer, the steps in order.
- **Star.** One knowledge: the card, the doors, the fog.

The controls are the same on every level: a finger turns, a pinch zooms, a tap flies. How to walk across the sky and not only turn is in section 13.

No text hangs on the screen **[D]** (§45). The card is a modal window: a double tap, a long press, the right mouse button or the "Read" button. A long press on another star shows its card without flying there.

At a star the names of the ways and of neighbouring stars appear only when the cursor is over them; the name of the current star is always visible **[D]** (§46). The game has a cursor of its own **[D]** (§46). Its look is a hypothesis: a ring that closes on the target as a reticle in the colour of the link. A phone has no cursor: the first tap names a way, the second one flies — a hypothesis.

## 6. The compass of links

The author called the question about the layout of the compass not relevant (§45). The compass stays only in the "atlas" mode; the "explorer" mode keeps the colour of the family.

In the "atlas" mode the six families of links **[D]** lie in the same directions from a star and have the same colours.

| Direction | Family | Meaning |
|---|---|---|
| up | explanation | why it is so |
| upper right | application | what it leads to |
| lower right | kinship and dispute | what is near and what is against |
| down | structure | what it consists of |
| lower left | history | who and when |
| upper left | cause | what it depends on |

The logic: left is where it came from, right is where it leads, up is why, down is what it is made of.

- A new star stands in the direction its kind of link pointed to. The thread to it has the colour of the family.
- With time the map reads without captions: blue threads downwards mean "consists of", yellow ones to the left mean "history".

## 7. Depth

The author: "it is a sphere, one must be able to dive into the depth", "the general is at the centre" **[D]**.

- General knowledge is closer to the core, bigger and hotter in colour. Specific knowledge is at the surface, smaller and warmer.
- The measure of generality in the concept is how many articles link to the knowledge (taken from the database, no AI). "Light" — 732, "Rayleigh scattering" — 76.
- The author will set the rule for placing stars later **[D]**; this is one candidate.

## 8. When there are too many links

Half of all knowledge has up to 15 candidate links, 3% has more than a hundred (probe 014). Six to eight doors at once are already too many: the author called it choice paralysis (§45). Links are shown gradually **[D]**; the modes "explorer" and "atlas" are the author's idea.

| Layer | Mode | What is seen |
|---|---|---|
| The route | both | one link: the next step. The main button |
| Three ways | explorer | three links, each with the name of its kind. "Other ways" pages by three |
| The AI's whole choice | atlas | all six to eight links on the compass |
| The fog | atlas and the card | everything else: a number and a list on request |

Which three come first is the author's open question. In the concept: one from each family in turn, in the order the AI gave; the visited ones go last. While there is no card there are no ways from the AI: then the candidates from the article go first by weight — reader transitions, a link back, the first paragraph, a correction for the kind of a knowledge (probe 018, the assistant's choice under §41).

"Roman Empire" has 366 links; the screen shows three ways and the route button.

## 9. Feedback

- A flight: the spark flies along the thread, the camera follows, the star flares up, the doors open one by one.
- The end of an expedition: the constellation flashes, its lines become solid.
- The phone vibrates briefly on arrival.
- The concept has no sound. It is needed, but that is a separate probe.

## 10. Three art directions

The three directions were in version 1 of the concept.

| | Cosmos | Atlas | Console |
|---|---|---|---|
| Image | living space: plasma balls, nebulae | an engraving from an old star atlas: gold on blue ink | a navigator's chart: rings of depth, target marks |
| Close to | the proof of concept of probe 003 | the atlas of Path of Exile | the galaxy map of Stellaris |
| Strength | beautiful at once | a face of its own, matches the product's name | the most readable, feels like a strategy game |
| Weakness | looks like many things | the stars are flat | cold |

**The author chose "Cosmos" [D]** (§45). "Atlas" and "Console" are rejected and removed from the concept. The author called the graphics of version 1 not good enough; version 2 is made anew — [probe 015](../probes/015-game-concept.en.md).

## 11. What the concept does not have

- No question input: six ready questions from probe 009. No generation.
- No bridges between constellations: the six routes share no knowledge.
- No sound or music.
- A knowledge with a hundred AI-chosen doors is not shown: each has six to eight.

## 12. Questions to the author, and the answers

The author answered on 8 December (§45).

| Question | The author's answer |
|---|---|
| Which style is the base? | "Cosmos" |
| Is the layout of the compass right? | "Not relevant" |
| Should version 1 get back rarity, collections, signatures? | "Not for now. I only want to work out the visual part. Beauty, convenience" |

Open: which links to show first when they are shown three at a time. Before the card probe 018 gave the answer; after the card it is open.

## 13. Moving across the sky, and the areas

Added on 8 December (§59). The author asked: "we need a way to move horizontally and vertically. We can turn, but we cannot go in a direction" — and said "we do the areas". Both parts are made in the service of probe 017 and in the artifact page. The author tried the moving: shifting with Shift and the mouse is "inconvenient", one should move with the mouse buttons (§61, the author's decision); the scheme below is already corrected. The author has not spoken about the areas. **The rest below is a hypothesis.**

### Moving

The camera looks at a point and turns around it. To go means to move the point itself: sideways and up in the plane of the screen, forward along the look. Turning stays as it was.

| What to do | Phone | PC |
|---|---|---|
| Turn the sky | one finger | the mouse with the left button held |
| Shift up, down, left, right | two fingers | the mouse with the right button held, alone or with the left one **[D]** (§61); keys A, D, R, F |
| Go forward and back | a pinch: at the nearest distance it does not stop but walks forward | the wheel does the same; keys W, S |
| Return the view to the star | the ⌖ button at the top right | the same |

- The step depends on the distance to the point: from afar the sky shifts fast, close up it shifts precisely.
- The ⌖ button appears only after a shift. A flight to a star also returns the usual view.
- One cannot go beyond the edge of the sky.
- The sky is "taken by hand": the mouse goes right — the sky goes right. This is the assistant's reading of the words "depending on the mouse".
- A right click that did not move still opens the card.
- Shifting with Shift and with the middle button is kept as a spare.
- There are no arrow buttons on the phone screen: two fingers replace them.

Checked in a browser on the PC: keys, the wheel, the return; the right button and two fingers — with synthetic events. **Not checked on a real phone.**

### Areas

The data is probe 020: a knowledge has one or two large areas out of eighteen and several area nodes.

- **Above the name of the star** — its large area, in a small line.
- **In the card** — a section "areas": the large areas as text, the area nodes as buttons, four at most. A button leads to the area node as to an ordinary star.
- **At a constellation on the sky level** — the area of the question: the one most frequent among the steps of the route.
- **At a way out of the fog** — on hover, the area of the knowledge it leads to.

What is not there: the colour and the place of a star by its area (the author kept the rule of star placement to themself), a filter by area, place and time.
