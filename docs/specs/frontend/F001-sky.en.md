# Spec F001 — the product sky

- **Version:** 1.0.1
- **Status:** approved
- **Date:** 9 December 2026
- **Russian version:** [`F001-sky.ru.md`](F001-sky.ru.md) — the author reads and approves the Russian one.

Basis — the author's words: "Spec B001 is accepted through the API; the new sky is the next spec, until then the author uses the probe" and "in a separate session I will start the front in parallel too" (discussion 2, §74); "let's start designing the front separately" and "A separate spec" about the card (§75).

## Related documents

The spec relies on them and does not retell them.

- The stack and why the client is on the web: [ADR 0006](../../adr/0006-frontend-stack.en.md). Code rules: [the sky standard](../../code-design/frontend.en.md).
- How the game works and looks: [game design](../../concept/design-01-game-design.en.md); the sample of behaviour — [probe 015, version 3](../../probes/015-game-concept.en.md) (accepted for version 1, §47) and the sky of [probe 017](../../probes/017-service-skeleton.en.md) (question, trail, areas, moving).
- The sample of the picture: [probe 021](../../probes/021-web-graphics-ceiling.en.md) (§69: "the quality itself reaches it"), [probe 022](../../probes/022-maximum-of-the-picture.en.md) (§72: the difference is barely visible).
- Contract of the endpoints: the OpenAPI description of [spec B001](../backend/B001-data-model-and-service-skeleton.ru.md). The sky goes only into it.
- Words and scenarios: [glossary](../../analysis/glossary.ru.md), [version 1 scenarios](../../analysis/use-cases.ru.md) — scenarios 1–5 and 7–9 from the side of the sky are in scope.

## Check against the constitution

| Article | How the spec follows it |
|---|---|
| 1. Version 1 is only for the author | No login, no users, no settings for others |
| 3. The next interesting thing is ready in advance | A star has three ways at once; after an answer — three next questions in one press |
| 4. Not monotonous | A picture at the level of probe 021: fog, living stars, glow |
| 5. The atlas is a three-dimensional game | Code and behaviour are a game: frame loop, camera, input, response (sky standard, section 1) |
| 6. The whole graph is not shown at once | The sky shows the author's trail and the neighbours of the current star, as in probe 017 |
| 7. Game mechanics are outside version 1 | No rarity, collections or signatures |
| 8. A local application, the phone over the home network | The sky opens from the phone over the home network; the firewall rule is only for the product's address and the home subnet, the consent is the approval of the spec (section "Behaviour") |
| 10. The content is made by AI, and this is visible | The mark "создано ИИ" (made by AI) on the answer and on the card |
| 12. The author is not asked constantly | The sky offers nothing to sort out; AI errors are a message, no queues |
| 13–14. Data; two layers | The sky does not go to the database: only through `/api`. Checking — on an instance that cannot write |
| 15. Language | Content and labels are in Russian; code and comments are in English |
| 16. Documents in two versions | The English version — after approval |
| 20. Spec, plan, tasks; specs of the sides are separate | Code in `src/sky/` — after approval and the author's word on the plan. The spec describes only the sky; what is needed from the service is in the B001 contract. The author judges beauty by eye |
| 26. Client graphics are of high quality | The frame chain and quality tiers of probe 021 go into the product |
| 27. A prototype is for ideas, the product is written from scratch | Code of probes 015, 017 and 021 is not copied to `src/sky/`: the sky repeats their behaviour and picture techniques, the code is written anew by the sky standard |

The sky does not touch articles 2, 9, 11, 17–19, 21–25. No conflicts. Checked against constitution version 0.4.

## Why

The author uses the sky of probe 017, and by the author's word the prototype is unfit for the product and keeps changing for the sake of ideas (§74). The product service of spec B001 is accepted without a sky. This spec gives the product a face: a sky on the ADR 0006 stack that does everything the author uses in the probe's sky, with a picture the author recognised as sufficient (§69). After acceptance the author moves from the probe to the product, the phone included; the product will start writing new cards under the card specs — B003 (service) and F002 (sky) (§75, §78).

## What is included

1. **The sky project in `src/`** — layout, layers `engine` / `game` / `ui` / `api`, Vite build: by ADR 0006 and the sky standard. The built files are served by the product service.
2. **The picture** — the scene techniques of probe 021 without the test objects, code written anew (article 27): a fog volume on the video card, alive (flow, billowing edges), background stars with twinkling, knowledge stars with glow and rays, the frame chain (HDR, glow, ACES). Two tiers: full (WebGPU) and simple (WebGL 2), chosen automatically.
3. **The sky on entry** (scenario 3): the constellations of all the author's questions, the stars where the author has been burn; the traveller is where they stopped.
4. **A question** (1, 2): the question field, waiting, the answer window with the route and three next questions; the constellation lands on the sky. The answer is found after a lost connection (§60).
5. **A star** (5, 8): a flight with a response (on the phone — a short vibration on arrival), the name of the current star is always visible, above it — the large area; three ways, "Другие пути" (Other ways) three at a time with a counter; "further along the route"; the "explorer" and "atlas" modes (§45). Areas are also at the constellation on the level of the sky and at a way out of the fog on hover, as in probe 017 (§59).
6. **The card** (7): a modal window on double or long press, right button without motion, and the button "Читать" (Read) (§45); description, links, area-knowledge buttons, the mark "создано ИИ". A foreign star — a card without a flight.
7. **Going back** (9): "Назад" (Back) at the top left (§45), the camera pulls away star → constellation → sky.
8. **Moving**: the right mouse button with motion shifts the sky (§61), the left one turns, the wheel and pinch — closer and farther, two fingers on the phone, the ⌖ button returns the view.
9. **Hover and cursor** (§46): names of ways and neighbouring stars — only on hover; a cursor of its own. On the phone — the first tap names a way, the second flies.
10. **The phone** (article 8): the same sky from the phone over the home network.
11. **Dry run** from the side of the sky: `?dry` on the page — all writing calls go with a dry run.
12. **Tests** of the pure logic of `game` (camera, placement, trail) — by the sky standard, section 4.

## What is deliberately not included

- **Writing a card with a button** (scenario 6) — separate specs: B003 (the service writes the card) and F002 (the sky asks for it and shows it) (the author's decision, §75, §78). The sky shows the cards that are already written.
- **The "Maximum" mode of probe 022** — the author barely saw the difference (§72). It stays in the probe.
- **The luminary and compass of probe 021** — test objects, not knowledge. The player's ship is an idea (§69), not included.
- **Search by name and a list of questions as a screen** (scenarios 10, 11) — there are no author decisions about them.
- **The rule for placing stars** — the author's (§17); placement is as in probe 017.
- **Sound**, the probe's "About the concept" window, new gestures beyond those listed.
- **Working without the service** (data in the browser, as in the artifact page).
- **A mode of walking the whole graph** — in the future, a separate spec (§77). The sky does not close it off: stars are requested and drawn in batches (sky standard, "Data").

## Behaviour

**The sky is the face of the product service.** The author opens the product's address on the PC or the phone and sees the sky at once: a splash screen while shaders build, then the author's constellations.

- The author asks a question. While the AI answers, the sky lives and can be used. After a few seconds the answer window opens; the constellation lands on the sky; three next questions are asked in one press.
- The connection dropped or the page was reloaded while the AI was answering — the answer appears when it is saved.
- The AI did not answer — a message in Russian; the sky keeps working.
- Pressing a way is a flight: a spark flies along the thread, the camera follows, the star flares up, the ways open. Arriving again opens nothing new.
- A star without a card has the start of the article and the ways out of the fog; there is no "Написать карточку" (Write a card) button. At a star with a card, "Читать" (Read) opens it.
- "Назад" (Back) returns to the previous star. After a reload the traveller is where they stopped.
- The sky lives slowly even without touches: the fog flows, the stars twinkle.
- On the phone it is all the same with fingers; text is readable without zooming.

**What changes on the author's PC.** By approving the spec the author agrees to one Windows firewall rule: incoming to the product service port only from the home subnet — like the rule for port 5080 (§54). The author confirms the administrator window. There are no other changes to the PC.

## Acceptance criteria

On the PC, the product service address:

1. Open the sky. The constellations of all asked questions are visible; the stars where the author has been burn, the others are dim; the traveller is where they stopped last time.
2. Ask a question not asked before. The answer with the mark "создано ИИ" (made by AI), a new constellation and three next questions appear. Press one of them — one more constellation lands.
3. Ask a question and reload the page at once. After a few seconds the answer and the constellation are in place.
4. Fly to a star the author has not visited. Its name is visible, above it — the area; three ways around. Hover over a way — a label with the name and the kind of link in the colour of the family, the cursor closes on the way as a reticle. "Другие пути" (Other ways) shows the next three, the counter decreases; the "atlas" mode at a star with a card shows all its links at once.
5. Double click on a star with a card (for example, "Свет" (Light)) — the card window: description, links, area-knowledge buttons, the mark "создано ИИ"; press an area-knowledge — a flight to it. At a star without a card "Читать" (Read) shows the start of the article; there is no "Написать карточку" (Write a card) button.
6. "Назад" (Back) returns to the previous star; reloading the page leaves it at the same star.
7. The right button with motion shifts the sky, the left one turns, the wheel zooms in; ⌖ returns the view to the star.
8. The picture: the fog flows, the stars twinkle, the knowledge stars glow. The author compares with the full tier of probe 021 and judges whether it is no worse.
9. With `?tier=simple` criteria 2, 4 and 6 hold the same way. With `?meter` the frame time is on screen: in the full tier on the PC — no more than 16.6 ms (60 frames per second) on the general view and at a star.

On the author's phone over the home network:

10. The sky opens; a question, a flight by pressing a way (the first tap names the way, the second flies), the card by long press, "Назад" (Back), turning by finger, moving with two fingers all work. With `?meter` — no more than 33 ms per frame (30 frames per second). The author says whether it is convenient.

Checking:

11. The page with `?dry`: ask a question and fly to a new star; there are no new rows in the author's layer.
12. The report of the `spec-reviewer` agent is attached: no conflicts with the criteria, the sky standard, ADR 0006 and the constitution, or each is named.

## Clarifications

The clarify-check was passed on 9 December 2026 and repeated after the author's answer. 15 places were found where two reasonable readers would build different things. 14 are settled below — this is the assistant's choice, the author can cancel it; one was decided by the author (§75): writing a card is a separate spec.

**Boundaries.**

1. **Order with spec B001.** The sky is written in parallel with the service (§74: "in parallel") — by the OpenAPI description of spec B001 and a stand-in service that answers with recorded responses. The sky is accepted on the real product service, after specs B001 and B002 are implemented — B002: the service serves the sky's files and opens on the home network.
2. **What the sky needs from the B001 contract.** Below, by scenario. If something is missing in the contract, spec B001 is fixed; the sky does not bypass it with endpoints of its own. The contract of spec B001 version 0.3 (section "Behaviour", clarification 3) covers these needs.

   | The sky needs | Scenario |
   |---|---|
   | The sky on entry: questions with routes, stars with visits, where the traveller stands; for a knowledge — name, kind, large area, measure of generality | 3 |
   | Ask a question and ask a next question; find a saved answer after a lost connection (list of questions, a question by number) | 1, 2 |
   | A knowledge on arrival: the start of the article, large areas and area-knowledge, first ways with kind and family, the number of ways in the fog, the card if written | 5, 7 |
   | Flight and "Назад" (Back) — into the trail; the response says whether it is the first visit | 4, 8, 9 |
   | A dry run at every writing endpoint; an error with a text for a human in Russian | all |

3. **Where it lives.** `src/sky/` next to the service; the build puts the finished files where the product service serves them from. The open question of the sky standard is closed by this.
4. **The area at a way out of the fog.** In the contract a way has the kind of knowledge and the family of the link, but not the area of the knowledge it leads to. On hover the sky asks for this knowledge by number and remembers the answer until reload; the contract is not extended.
5. **The self-rotation of the sky** of probe 021 is not carried over: in the game the camera stands at a star, and the scene itself gives the motion. The sky of probe 017 does not have it either.

**Behaviour.**

6. **An empty sky** (no questions): the question field is open at once, the camera is at the general view. The traveller appears at the first star of the first route.
7. **The first entry without a trail** — the camera at the last asked question, at the constellation level.
8. **One question at a time.** While the AI answers, the question field is busy; flying around the sky is allowed. The same question twice — two constellations (decided so in spec B001).
9. **A star outside the registry** (no article in Wikipedia): the name and "статьи в Википедии нет" (there is no Wikipedia article), no ways out of the fog; the card — if written.
10. **The flight was not saved** (connection lost): the flight on screen has already happened, the star burns until reload; the message "перелёт не записан, нет связи с атласом" (the flight is not saved, no connection to the atlas). No retry.
11. **The service does not answer on entry** — a splash screen with the text "атлас не отвечает" (the atlas does not respond) and a retry every 5 seconds.
12. **A browser without WebGL 2** — the text "этот браузер не умеет трёхмерную графику" (this browser cannot do three-dimensional graphics). Without WebGPU — the simple tier, silently.

**Checking.**

13. The assistant checks the sky only on an instance of the product that cannot write (the dry-run setting of spec B001) and on the page with `?dry`. The working sky is not clicked during checking (sky standard, section 4).

**Size.** Twelve criteria: scenarios are reduced to one per action of the author. It is possible to split into two specs (the picture and flights apart from the question), but then the first does not replace the probe and gives the author less than they have.

**Words.** "Traveller", "quality tier", "the modes 'explorer' and 'atlas'" go into the glossary, section "Sky", together with the approval of the spec: they are not in the code before that.

## Open questions

There are no questions for the author.

**Decided by the author (§75): writing a card is a separate spec** (option A): "A separate spec". Since §78 these are two specs — B003 and F002. Until they are implemented, the product sky shows only the cards that are already written.

**The assistant's choice accepted while preparing the draft:**

- The number: §74 — "the new sky is the next spec"; since §78 the frontend specs have their own count — F001.
- The scope — everything the author uses in the sky of probe 017, except writing a card; the details of behaviour — by the sample of probe 015 version 3 and probe 017.
- From the picture — the full and simple tiers of probe 021; not "Maximum", the luminary and the compass.
- The phone is included: without it the product sky would not replace the probe (article 8).

## Version history

| Version | Date | What changed | Status |
|---|---|---|---|
| 0.1 | 09.12.2026 | First draft | draft |
| 0.2 | 09.12.2026 | Clarify-check: 13 clarifications — the assistant's choice; criteria reduced from 16 to 12; one question to the author — writing a card | draft |
| 0.3 | 09.12.2026 | The author's answer (§75): the card is a separate spec. Checked against the contract of spec B001 version 0.3; a clarification about the area at a way out of the fog; no questions to the author | draft |
| 0.4 | 09.12.2026 | The mode of walking the whole graph (§77) — in "not included", in the future; the behaviour of the spec does not change | draft |
| 0.4.1 | 09.12.2026 | The spec moved to `docs/specs/frontend/` and is called F001; the service spec is B001 (§78). Behaviour did not change | draft |
| 0.4.2 | 09.12.2026 | By §78: writing a card is specs B002 and F002, not one spec for both sides. Behaviour did not change | draft |
| 0.4.3 | 09.12.2026 | Check against constitution 0.4: articles 20 and 27 — probe code is not copied, the picture repeats the techniques. Behaviour did not change | draft |
| 1.0 | 09.12.2026 | Approved by the author: "апрув спеки" (approve the spec) (§79) | approved |
| 1.0.1 | 09.12.2026 | Numbers without a change of behaviour: the card is B003 and F002; the sky's files and the home network come from spec B002 | approved |
