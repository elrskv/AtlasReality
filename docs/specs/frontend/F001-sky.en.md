# Spec F001 — the product sky

- **Version:** 1.1
- **Status:** approved, version 1.1 (§117: «утверждаю» ("I approve"), 10 December 2026; the author read the revision of commit b412855). The simple mode on WebGL 2 is cancelled (article 26, §111); its code remains until WebGPU is checked on the author's iPhone (ADR 0006, addendum 1)
- **Date:** 10 December 2026
- **Russian version:** [F001-sky.ru.md](F001-sky.ru.md)

Basis — the author's words: «Спека B001 принимается через API; новое небо — следующей спекой, до неё автор пользуется пробой» ("Spec B001 is accepted through the API; the new sky is the next spec, until then the author uses the probe") and «в отдельной сессии ещё и фронт начну в параллель делать» ("in a separate session I will also start the front end in parallel") (discussion 2, §74); «давай начнем проектировать отдельно фронт» ("let's start designing the front end separately") and «Отдельной спекой» ("A separate spec") about the card (§75).

Version 1.1 — in the author's words, after comparing the sky with probe 021: «вращения камеры нет как в прототипе, света, анимаций, средств тестирования и наблюдения метрик с замерами» ("there is no camera rotation as in the prototype, no light, no animations, no testing tools and no observation of metrics with measurements") (§110) and «игра рассчитана для тех у кого есть видюха точно» ("the game is built for those who definitely have a video card") (§111, article 26 of constitution 0.9).

## Related documents

The spec relies on them and does not retell them.

- The stack and why the client is on the web: [ADR 0006](../../adr/0006-frontend-stack.en.md) with addendum 1 — only WebGPU (§111). Code rules: [sky standard](../../code-design/frontend.en.md).
- How the game works and looks: [game design](../../concept/design-01-game-design.en.md); the sample of behaviour — [probe 015, version 3](../../probes/015-game-concept.en.md) (accepted for version 1, §47) and the sky of [probe 017](../../probes/017-service-skeleton.en.md) (question, trail, areas, moving).
- The sample of the picture: [probe 021](../../probes/021-web-graphics-ceiling.en.md) (§69: «само качество дотягивает» ("the quality itself reaches it")), [probe 022](../../probes/022-maximum-of-the-picture.en.md) (§72: the difference is barely visible).
- The contract of the endpoints: the OpenAPI description of [spec B001](../backend/B001-data-model-and-service-skeleton.en.md). The sky talks only to it.
- Words and scenarios: [glossary](../../analysis/glossary.ru.md), [version 1 scenarios](../../analysis/use-cases.ru.md) — scenarios 1–5 and 7–9 from the sky's side are included here.

## Check against the constitution

| Article | How the spec follows it |
|---|---|
| 1. Version 1 is only for the author | There is no entry, users or settings for others |
| 3. The next interesting thing is ready in advance | A star has three ways at once; after an answer — three next questions in one press |
| 4. Not monotonous | A picture at the level of probe 021: fog, living stars, glow |
| 5. The atlas is a three-dimensional game | Code and behaviour are those of a game: frame loop, camera, input, response (sky standard, section 1) |
| 6. The whole graph is not shown at once | The sky shows the author's trail and the neighbours of the current star, as in probe 017 |
| 7. Game mechanics are outside version 1 | There are no rarities, collections or signatures |
| 8. A local application, the phone over the home network | The sky opens from the phone over the home network via https — spec B002 provides it; the firewall rule is only for the product's address and the home subnet, and the consent is the approval of this spec (section "Behaviour") |
| 10. The content is made by AI, and this is visible | The mark «создано ИИ» ("made by AI") on the answer and on the card |
| 11. Wikidata is the passport, the graph is built by AI | Until there is a card, the first ways follow the article's link rule; for a star with a card the ways are the card's links (clarification 21) |
| 12. The author is not asked constantly | The sky offers nothing to sort out; AI errors are shown as a message, with no queues |
| 13–14. Data; two layers | The sky does not go to the database: only through `/api`. Checking does not write to the author's layer: the read-only check runs on an instance that cannot write, the writing check runs on the copy `atlas_try` (clarification 13) |
| 15. Language | Content and labels are in Russian; code and comments are in English. The interface is localized from the start (§114): labels, hints and messages are in locale files, the first language is Russian («Что входит» ("What is included"), item 13) |
| 16. Documents in two versions | The English version — after approval |
| 20. Spec, plan, tasks; the specs of the two sides are separate | Code in `src/sky/` — after the author approves the spec; the plan and tasks are accepted by the assistant after a blind check (articles 18, 20), acceptance by the author. The spec describes only the sky; what is needed from the service is in the B001 contract. The author judges beauty by eye |
| 25. Tests run on a copy of the reference database | Acceptance and checks run on copies (`atlas_test` for reading, `atlas_try` for writing); the working database does not take part (clarification 13) |
| 26. Client graphics are of high quality; the game is for devices with a video card | The frame chain of probe 021 and the light of «Максимума» ("Maximum") of probe 022 go into the product; the sky is drawn only on WebGPU, there is no simple mode; on a device without WebGPU — a message instead of the sky |
| 27. The prototype is for ideas; the product is written from scratch | The code of probes 015, 017 and 021 is not copied into `src/sky/`: the sky repeats their behaviour and picture techniques, and the code is written anew by the sky standard |

The sky does not touch articles 2, 9, 17–19, 21–24. There are no conflicts. Checked against constitution version 0.10.

## Why

The author uses the sky of probe 017, and in the author's words the prototype is unfit for the product and keeps changing for the sake of ideas (§74). The product service of spec B001 is accepted without a sky. This spec gives the product a face: a sky on the ADR 0006 stack that can do everything the author uses in the probe's sky, with a picture the author has recognised as sufficient (§69). After acceptance the author moves from the probe to the product, including on the phone; the product will start writing new cards under the card specs — B003 (service) and F002 (sky) (§75, §78).

## What is included

1. **The sky project in `src/`** — layout, layers `engine` / `game` / `ui` / `api`, Vite build: per ADR 0006 and the sky standard. The built files are served by the product service.
2. **The picture** — the scene techniques of probe 021 without the test objects, the code written anew (article 27): a fog volume on the video card, background stars, knowledge stars with glow and rays, the frame chain (HDR, glow, ACES). One mode, WebGPU only (article 26, §111): there is no simple mode on WebGL 2.
   - **The light** (§110): the star where the author stands lights the scene — the gas around it with its own shadows (dense gas blocks the light, rays are visible through the dust), as the light of «Максимума» in probe 022 — and the sides of neighbouring knowledge stars that face it.
   - **Animations** (§110): the fog flows and billows at the edges; background stars twinkle; the knowledge stars' plasma boils, the ball slowly rotates, the spots drift, the halo breathes, the rays tremble and slowly turn; the author's star has a living corona — its rays change length and breathe.
   - **Reveal** (§112): a star where the author has not been is the same living star as a visited one: the plasma flows, the halo breathes, the rays tremble; it is only dimmed, not a grey or flat ball. On the first visit the star is revealed by a flash and a wave spreading across the halo, not by a change of colour (clarification 22).
   - **Self-rotation** (§110): while the author does not touch the sky, the camera slowly rotates around the point it looks at, as in probe 021.
   - **Meter panel** (§110): with `?meter` — the frame time, the frame cost, «Замер 15 с» ("Measurement 15 s"), what is drawn (stars, ray steps, volume, light), and how many seconds after the start the first frame appeared.
3. **The sky on entry** (scenario 3): the constellations of all the author's questions; the stars where the author has been burn; the traveller is where they stopped.
4. **A question** (1, 2): the question field, waiting, the answer window with the route and three next questions; the constellation lands on the sky. The answer is found after a lost connection (§60).
5. **A star** (5, 8): a flight with a response (on the phone — a short vibration on arrival); the name of the current star is always visible, above it — the large area; three ways, «Другие пути» ("Other ways") three at a time with a counter; «дальше по маршруту» ("further along the route"); the "explorer" and "atlas" modes (§45). Areas are also shown at the constellation on the level of the sky, and at a way out of the fog on hover, as in probe 017 (§59).
6. **The card** (7): a modal window on double or long press, the right button without motion, and the button «Читать» ("Read") (§45); description, links, area-knowledge buttons, the mark «создано ИИ» ("made by AI"). A foreign star — a card without a flight.
7. **Going back** (9): «Назад» ("Back") at the top left (§45); the camera pulls away star → constellation → sky.
8. **Moving**: the right mouse button with motion shifts the sky (§61); the left one rotates it; the wheel and pinch bring it closer and farther; two fingers on the phone; the ⌖ button returns the view.
9. **Hover and cursor** (§46): the names of ways and neighbouring stars — only on hover; a cursor of its own. On the phone — the first tap names a way, the second flies.
10. **The phone** (article 8): the same sky from the phone over the home network.
11. **Dry run** from the sky's side: `?dry` on the page — all writing calls go as a dry run.
12. **Tests** of the pure logic of `game` (camera, placement, trail) — per the sky standard, section 4.
13. **Localization** (article 15, §114): everything the author sees — labels, hints, error messages, area names and check marks — lives in locale files (`ui/locales/ru.ts`; every locale has the same keys, checked by the compiler); the code holds only keys; the first and so far only language is Russian. The sky shows a service message by its error code (`type`) from its own locale; the service's text only if there is no such code in the locale. The atlas content (knowledge names, cards) comes from the service and is not translated by the locale (article 15, §32).

## What is deliberately not included

- **Writing a card with a button** (scenario 6) — separate specs: B003 (the service writes the card) and F002 (the sky asks for it and shows it) (the author's decision, §75, §78). The sky shows the cards that are already written.
- **The «Максимум» mode of probe 022 as a separate mode** — the author barely saw the difference (§72). Its light goes into the single mode (§110, "What is included", item 2); the 256³ volume, 600 thousand stars, TRAA, the lens and shadows from models stay in the probe.
- **The luminary and compass of probe 021** — test objects, not knowledge (§110: «компас же был просто тестом» ("the compass was just a test")). A close-up of a knowledge star is its own, not the probe's luminary. The player's ship is an idea (§69), not included.
- **Switching quality modes** on the meter panel: there is one mode.
- **Search by name and a list of questions as a screen** (scenarios 10, 11) — the author has made no decisions about them.
- **The rule for placing stars** — the author's (§17); placement is as in probe 017.
- **Sound**, the probe's "About the concept" window, new gestures beyond those listed.
- **Working without the service** (data in the browser, as in the artifact page).
- **A mode of walking through the whole graph** — in the future, a separate spec (§77). The sky does not block it: stars are drawn in batches (sky standard, «Данные» ("Data")). The full sky snapshot arrives in one go (`GET /api/sky` of spec B001), the star's neighbours in a separate request; loading the sky in portions — together with the walking mode, with a change to the B001 contract.

## Behaviour

**The sky is the face of the product service.** The author opens the product's address on the PC or the phone and immediately sees the sky: a splash screen while the shaders build, then the author's constellations.

- The author asks a question. While the AI answers, the sky keeps living and can be used. After a few seconds the answer window opens; the constellation lands on the sky; three next questions are asked in one press.
- The connection dropped or the page was reloaded while the AI was answering — the answer appears when it is saved.
- The AI did not answer — a message in Russian; the sky keeps working.
- Pressing a way is a flight: a spark flies along the thread, the camera follows, the star flares up, the ways open. Arriving again opens nothing new.
- A star without a card has the start of the article and the ways out of the fog; there is no «Написать карточку» ("Write a card") button. For a star with a card, «Читать» ("Read") opens it.
- «Назад» returns to the previous star. After a reload the traveller is where they stopped.
- The sky lives slowly even without touches: the fog flows, the stars twinkle, the knowledge stars boil and breathe, the camera slowly rotates.
- The page loaded, but the browser does not provide WebGPU (an old browser, or WebGPU is switched off) — instead of the sky, a message that the atlas needs a video card and what to do. An http address on the home network is not served by the service at all (spec B002): there is no page there, and no message either.
- On the phone it is all the same with fingers; text is readable without zooming.

**What changes on the author's PC.** By approving the spec the author agrees to one Windows firewall rule: incoming traffic to the product service port only from the home subnet — like the rule for port 5080 (§54). The author confirms the administrator window. There are no other changes to the PC.

## Acceptance criteria

On the PC, at the product service's address:

1. Open the sky. The constellations of all the questions asked are visible; the stars where the author has been burn, the others are the same living stars, only dimmed: the plasma flows, the halo breathes; the traveller is where they stopped last time.
2. Ask a question not asked before. The answer appears with the mark «создано ИИ» ("made by AI"), a new constellation, and the three next questions. Press one of them — one more constellation lands.
3. Ask a question and reload the page at once. When the AI answers (up to 200 seconds), the answer and the constellation are in place; ask the same text twice and reload — each answer finds its own submission.
4. Fly to a star the author has not visited. The star is revealed by a flash and a wave (clarification 22): the author sees the transition with their own eyes; in the constellation of the answer, where neighbouring stars are closest on screen, the flash does not flood them; after the transition the star burns like a visited one. Its name is visible, above it — the area; three ways around it. Hover over a way — a label with the name and the kind of link in the colour of the family; the cursor locks onto the way like a crosshair. «Другие пути» ("Other ways") shows the next three, the counter decreases; the "atlas" mode at a star with a card shows all its links at once (without ways out of the fog). At a star with a card, «Другие пути» pages through the card's links. For a star on two routes, «Дальше по маршруту» ("Further along the route") follows the route the author walked — and after a reload.
5. Double-click a star with a card (for example, «Свет» ("Light")) — the card window: description, links, area-knowledge buttons, the mark «создано ИИ»; pressing an area-knowledge — a flight to it. For a star without a card, «Читать» shows the start of the article; there is no «Написать карточку» button.
6. «Назад» at a star returns to the previous star; where there is nobody behind — the camera moves back to the constellation level, and from there — to the whole sky. Zoom the camera out with the wheel to the constellation and press «Назад» — the camera goes to the whole sky, the trail does not change. A page reload leaves you at the same star.
7. The right button with motion shifts the sky; the left one rotates it no slower than in probe 021; the wheel zooms in; ⌖ returns the view to the star. Leave the sky for 20 seconds — the camera slowly rotates; touch it — the rotation stops.
8. The picture: the fog flows and billows, the stars twinkle, the knowledge stars boil, rotate and breathe; the author's star has a living corona, and its light falls on the gas with shadows and on the neighbouring stars. The author compares with the full mode of probe 021 and the light of «Максимума» of probe 022, and judges whether it is no worse.
9. With `?meter` — the meter panel: the frame time and the «Цена кадра» ("frame cost"), «Замер 15 с», what is drawn, the first frame. On the PC the sky holds 60 frames per second on the general view and at the star «Свет» (clarification 16). Open the sky in a browser without WebGPU — instead of the sky, a message on what to do.

On the author's phone over the home network:

10. The address over https (spec B002), the author's iPhone, Safari with WebGPU (the latest iOS 26.x, clarification 17). The sky opens; a question, a flight by pressing a way (the first press names the way, the second flies), the card by long press, «Назад», turning with a finger, moving with two fingers all work. With `?meter` — the median of «Замера 15 с» is no more than 34.3 ms per frame (30 frames per second, clarification 16). The author says whether it is convenient.

Checking:

11. The page with `?dry` on an instance that writes to a copy of the database: ask a question and fly to a new star. All writing calls in the network log go as a dry run; there are no new rows in the copy.
12. The report of the `spec-reviewer` agent is attached: there are no conflicts with the criteria, the sky standard, ADR 0006 and the constitution, or each is named. No line visible to the author lies outside the locale files: a linter rule forbids string literals, template strings and markup text with Cyrillic in `src/sky/src` outside `ui/locales/` (tests are the exception), and `npm run check` passes. In `src/sky/index.html` the page title and the canvas caption stand before the script runs; the script replaces them with the locale's strings.

## Clarifications

The clarify-check was passed on 9 December 2026 and repeated after the author's answer. 15 places were found where two reasonable readers would build different things. 14 are settled below — this is the assistant's choice, which the author can cancel; one was decided by the author (§75): writing a card is a separate spec.

**Boundaries.**

1. **Order with spec B001.** The sky is written in parallel with the service (§74: «в параллель делать» ("in parallel")) — against the OpenAPI description of spec B001 and a stand-in service that answers with recorded responses. The sky is accepted on the real product service, after specs B001 and B002 are implemented — B002: the service serves the sky's files and opens on the home network.
2. **What the sky needs from the B001 contract.** Below, by scenario. If something is missing in the contract, spec B001 is corrected; the sky does not get around it with endpoints of its own. The contract of spec B001 version 0.3 (section "Behaviour", clarification 3) covers these needs, except for two lines marked «версия 1.1» ("version 1.1"): the question's submission number and the error code for each error will come with B001 1.3 (the backend session agreed; the change comes after B002). Until then, criterion 3 is checked without a second identical question in a row (clarification 18).

   | The sky needs | Scenario |
   |---|---|
   | The sky on entry: questions with routes, stars with visits, where the traveller stands; for a knowledge — name, kind, large area, measure of generality | 3 |
   | Ask a question and ask a next question; find a saved answer after a lost connection (list of questions, a question by number) | 1, 2 |
   | A knowledge on arrival: the start of the article, large areas and area-knowledge, first ways with kind and family, the number of ways in the fog, the card if written | 5, 7 |
   | Flight and «Назад» — into the trail; the response says whether it is the first visit | 4, 8, 9 |
   | A dry run at every writing endpoint; an error with a code in the `type` field (`ProblemDetails`) and a text for a human in Russian (the code — for the sky's locale, §114; version 1.1) | all |
   | The question's submission number from the sky: the answer is found by it after a lost connection (clarification 18; version 1.1) | 1, 2 |

3. **Where it lives.** `src/sky/` next to the service; the build puts the finished files where the product service serves them from. The open question of the sky standard is closed by this.
4. **The area at a way out of the fog.** The contract has the kind of knowledge and the family of the link for a way, but not the area of the knowledge it leads to. On hover the sky asks for this knowledge by number and keeps the answer until a reload; the contract is not extended.
5. **The self-rotation of the sky** is included in version 1.1 (§110; it was not carried over in 1.0). The camera rotates around the point it looks at: at a star — around the star, at the general view — around the centre of the sky; one revolution per 4 minutes, as in probe 021. It starts when the author has not touched the sky for 20 seconds and nothing is flying; any touch, wheel or flight stops it; smoothly, without a jerk. The assistant's choice.

**Behaviour.**

6. **An empty sky** (no questions): the question field is open at once, the camera is at the general view. The traveller appears at the first star of the first route.
7. **The first entry without a trail** — the camera is at the last asked question, at the constellation level.
8. **One question at a time.** While the AI answers, the question field is busy; flying around the sky is allowed. The same question twice — two constellations (decided so in spec B001).
9. **A star outside the registry** (no article in Wikipedia): the name and «статьи в Википедии нет» ("there is no Wikipedia article"), no ways out of the fog; the card — if written.
10. **The flight is not confirmed** (the service's answer did not come): the flight has already happened on screen, but the star is listed as unconfirmed — the service could have saved it entirely, partly, or not at all. The message «перелёт не подтверждён, нет связи с атласом» ("the flight is not confirmed, there is no connection to the atlas"). Before the next writing call and on reload the sky reads the trail (`GET /api/trail`) and the sky (`GET /api/sky`) and shows what is saved. «Назад» goes by the trail only when the trail has confirmed the flight. There is no retry.
11. **The service does not answer on entry** — a splash screen with the text «атлас не отвечает» ("the atlas does not respond") and a retry every 5 seconds.
12. **A browser without WebGPU** (§111) — instead of the sky, the text: «Атласу нужна видеокарта, а этот браузер не даёт WebGPU. На ПК откройте в Chrome или Edge; на телефоне — адрес атласа по https» ("The atlas needs a video card, and this browser does not provide WebGPU. On a PC, open it in Chrome or Edge; on a phone — the atlas address over https"). There is no silent switch to WebGL 2 (ADR 0006, addendum 1). The text is the assistant's choice.

**Checking.**

13. **Where to check.** No check writes to the author's layer (article 25). The assistant checks the reading scenarios on an instance that cannot write (the dry run of spec B001). The writing ones — criteria 2, 3, 4, 6 and 11 — on an instance with writing allowed into its own copy of the database `atlas_try` (`product-test-write`, port 5093, only from this PC, the AI from `replay` files; tasks of spec B001, the backend session's answer of 10 December): there the question is saved, it can be continued and found after a reload. Writing into the copy `atlas_test` is not allowed: the tests (B001) clean it. The phone (criterion 10) — on `product-test-phone` of spec B002: https, dry run on the copy `atlas_test`; the question is asked and answered there, but not saved. The author accepts by the criteria on the same instances; the working database does not take part in acceptance (B002). The working sky is not clicked during checking (sky standard, section 5).

**Version 1.1** (the assistant's choice; the author may cancel it).

14. **The light of the star.** The star where the author stands is the light source. The gas: the light volume on the video card, as in «Максимуме» of probe 022 (128³, recomputed on a flight and every few frames): light passes through the gas and weakens in dense gas, and the gas scatters it forward — rays are visible through the dust. Knowledge stars closer than 300 world units to it brighten on the side facing it. The light takes no more than 4 ms of frame time on the PC; if it does not fit criterion 9, the light volume is reduced, not switched off.
15. **Animations — numbers.** The twinkling of background stars — two waves per star, each with its own phase; the knowledge stars' plasma — noise along three axes, one revolution of the ball per 2–3 minutes; the halo breathes at ±12 %, the rays tremble at ±30 % of length and turn at 0.1 rad/s; each star has its own phase. The corona of the author's star: its rays change length and turn, and it breathes at ±12 %. The numbers are from probe 021; they are checked by eye on frames one second apart.
16. **The meter panel** — only by `?meter` (or `?debug`, the same thing); in the ordinary sky there is no panel. «Замер 15 с» — 15 seconds without touches, then the median, and the 90th and 99th percentiles of the intervals between frames. «Цена кадра» ("frame cost") — the frame time with the video card's work, frames back to back without waiting for the screen. The light of the star can be switched off on the panel — for comparison. The panel does not write to the database and does not go to `/api`.
    - **Thresholds.** «Держит 60 кадров в секунду» ("holds 60 frames per second") — the median of «Замера 15 с» is no more than 1000/60 ms with a tolerance of 0.5 ms (up to 17.2 ms); «30 кадров» ("30 frames") — 1000/30 ms with a tolerance of 1 ms (up to 34.3 ms); the 99th percentile — no more than twice that. On the PC: RTX 3080, a browser window of 1920×1080 at 100 % scale, pixel density as the sky draws it; data — the copy `atlas_test`; scenes — the whole sky after «⌖» from the general view, and the star «Свет» (it has a card). The phone — as the author opens it, the same scenes. The light (4 ms) — the difference between the medians of «Цены кадра» with and without the light at the star «Свет»; the frames of the light volume recomputation are included in the measurement.
17. **The phone** (§116: «айфон. Но должно быть норм на обеих версиях» ("iPhone. But it should be fine on both versions")). The sky on the phone requires https at the home address (spec B002) and a browser with WebGPU. Acceptance under criterion 10 — on the author's iPhone in Safari; Android (Chrome) should work the same way, but while there is no phone at hand it is marked "not checked". The sky does not rely on the features of one browser: only WebGPU core capabilities; optional ones (`timestamp-query`) are checked by their presence on the adapter (ADR 0006, addendum 1). Browsers on the iPhone usually run on the Safari engine (in the EU there are other engines too), so Chrome there usually changes nothing.
    - **What the iPhone needs.** WebGPU in Safari is on by default from Safari 26 — that is iOS 26 and later; on iOS 18 and earlier there is no WebGPU, and instead of the sky there will be a message (clarification 12). For acceptance — the latest iOS 26.x: WebKit has recorded WebGPU failures on iOS (some fixed in the WebKit code without a named release, and in 26.4 itself a known regression, fixed later), and a release without them cannot be named in advance. The author's iOS version is still being clarified. Android: Chrome 121 and later, Android 12 and later (per Chrome documents, not checked).
    - **What is known about three.js on the iPhone.** On the three.js forum there is a report that `WebGPURenderer` of version r184 works on the iPhone. Our compute passes — the filling of the fog volume (once on entry) and the light volume (every few frames, item 14) — have not been checked on iOS. The fog volume is written to a 3D storage texture of format `rgba8unorm`; the light volume will be written to `rgba16float` (it is not yet in the code): both formats are from the WebGPU core, write only.
    - **Risks.** (a) In Safari `timestamp-query` may be absent — it is checked on the adapter; without it, «Цена кадра» on the iPhone is measured by frames back to back, waiting for the video card's queue, and comes out coarser (ADR 0006). (b) Memory: the iOS tab limit is lower than on the PC; there is one mode, and the phone takes the same fog volume as the PC, 192³ (the 256³ of «Максимума» fits nowhere). If it does not fit, the discrepancy goes to the author; making the picture lighter for the phone is the author's decision (ADR 0006). (c′) Compute passes: a WebKit report of failures on iOS with many command buffers in a row is open; the advice from there is to keep one buffer in flight and to combine the compute passes. The light volume is recomputed in one pass every few frames, not in separate buffers in a row. (c) Heating: after 15 minutes a frame may become slower — this is the second outcome of the phone check (ADR 0006). (d) If WebGPU on the author's iPhone does not start or does not fit in 34.3 ms, this goes to the author before acceptance (clarification 16, ADR 0006), and is not bypassed with a simple mode. The first step after the https from B002 is to run the sky on the author's iPhone.
18. **The answer after a break.** Each question submission gets its own number (UUID) from the sky; the sky passes it to the service and remembers it in the browser until the answer arrives; after a break or a reload it looks for the answer by this number. This is a requirement on the B001 contract (clarification 2). While it is absent — search by text and time: the same text, asked not earlier than the submission; of several, the last one; then the sky cannot tell apart two identical questions in a row. The deadline — 200 seconds from the submission (the service waits for the AI up to 180); if not found — the message «ответ не найден, вопрос можно задать снова» ("the answer was not found, the question can be asked again").
19. **«Назад».** The level of the camera is the one the last flight or «Назад» sent it to; if the hand has moved the camera closer or farther since then — the level is by distance (as in the sky standard). At the star level — a step back along the trail (`POST /api/trail/back`); if there is nobody behind — the camera goes to the constellation level. At the constellation level — to the whole sky; the trail does not change; on the whole sky the button does nothing.
20. **«Дальше по маршруту».** The sky remembers in the browser the route the author walks: the question's number and the step. The route is chosen when the author opens an answer or flies along a step of a route; «дальше» ("further") follows it. A flight to the side does not reset the route: on returning to its star the author continues it. If there is no remembered route, or the current star is not on it — the route by which the author came (the previous star is the step before the current one); otherwise the last of the routes that continue from here. On the last step there is no button.
21. **«Другие пути» and «атлас».** While a star has no card, the "explorer" mode pages through the first three ways the service gave by the article's link rule; for a star with a card — the card's links (article 11, §114). The counter — how many of them are not yet shown; after the last page — back to the first. Ways out of the fog beyond this do not open — there are no portions of the fog in the B001 contract. The "atlas" mode — all the card's links at once; without a card — the same as the "explorer" mode.
22. **Reveal of the star** (§112, §115). The star where the author has not been is drawn with the same ball of plasma, halo and trembling rays as a visited one, but dimmed: brightness below the glow threshold; the plasma flows, the halo breathes. On the first entry — option B of probe 025, «вспышка и волна» ("flash and wave") (the author's choice, §115), in the soft setting B′ (the assistant's choice under §41; the author may cancel it or correct it after checking by eye): a warm white flash that halves in 0.09 s (the addition to the surface brightness is no more than 1.1, to the halo — 0.5, to the rays — 0.6), so its glow stays in the star's own halo and does not flood the neighbours; along the halo from the star out to its edge a ring spreads and fades by 1.5 s; the star burns like a visited one by 0.45 s. Stars where the author has already been do not reveal again when the sky loads — they simply burn. There is no transition for stars that became visited not in front of the author (for example, on another device): they burn from the load.

**Size.** Twelve criteria (in 1.1 there are still as many: the simple mode is gone, and the message without WebGPU is part of criterion 9): scenarios are reduced to one per action of the author. It is possible to split into two specs (the picture and flights apart from the question), but then the first does not replace the probe and gives the author less than the author already has.

**Words.** «Путешественник» ("traveller"), «самоповорот» ("self-rotation"), «панель замеров» ("meter panel"), «режимы „исследователь“ и „атлас“» ("the "explorer" and "atlas" modes") go into the glossary, section «Небо» ("Sky"), together with the approval of the spec: they are not in the code before that.

## Open questions

There are no questions for the author. The author chose the kind of reveal (§115): option B of probe 025.

**Decided by the author (§75): writing a card is a separate spec** (option A): «Отдельной спекой». Since §78 these are two specs — B003 and F002. Until they are implemented, the product sky shows only the cards that are already written.

**The assistant's choice accepted while preparing the draft:**

- The number: §74 — «новое небо — следующей спекой»; since §78 the frontend specs have their own count — F001.
- The scope — everything the author uses in the sky of probe 017, except writing a card; the details of behaviour — by the sample of probe 015 version 3 and probe 017.
- From the picture (1.0) — the full and simple modes of probe 021; «Максимум», the luminary and the compass — no. In 1.1 the simple mode was dropped (§111), the light of «Максимума» was added (§110).
- The phone is included: without it the product sky would not replace the probe (article 8).

## Version history

| Version | Date | What changed | Status |
|---|---|---|---|
| 0.1 | 09.12.2026 | First draft | draft |
| 0.2 | 09.12.2026 | Clarify-check: 13 clarifications — the assistant's choice; criteria reduced from 16 to 12; one question to the author — writing a card | draft |
| 0.3 | 09.12.2026 | The author's answer (§75): the card is a separate spec. Checked against the contract of spec B001 version 0.3; a clarification about the area at a way out of the fog; no questions to the author | draft |
| 0.4 | 09.12.2026 | The walking mode for the whole graph (§77) — in «не входит» ("not included"), for the future; the behaviour of the spec does not change | draft |
| 0.4.1 | 09.12.2026 | The spec moved to `docs/specs/frontend/` and is called F001; the service spec is B001 (§78). Behaviour did not change | draft |
| 0.4.2 | 09.12.2026 | By §78: writing a card is specs B002 and F002, not one spec for both sides. Behaviour did not change | draft |
| 0.4.3 | 09.12.2026 | Check against constitution 0.4: articles 20 and 27 — probe code is not copied, the picture repeats the techniques. Behaviour did not change | draft |
| 1.0 | 09.12.2026 | Approved by the author: «апрув спеки» ("approve the spec") (§79) | approved |
| 1.0.1 | 09.12.2026 | Numbers without a change in behaviour: the card is B003 and F002; the sky's files and the home network come from spec B002 | approved |
| 1.1 | 10.12.2026 | §110 and §111: WebGPU only, a message without it; self-rotation; the star's light on the gas with shadows and on the neighbours; the animations of stars and the corona named; the meter panel via `?meter`; criteria 7–10 rewritten; clarifications 5, 12, 14–17. Blind check by GPT: the simple mode of 1.0.1 cancelled by article 26; the plan and tasks — with the assistant (article 20); writing scenarios — on a copy of the database; clarifications 10, 13, 16 made more precise, 18–21 — the answer after a break, «Назад», the route, «Другие пути»; criteria 3, 4, 6, 11. Second check by GPT (constitution 0.10): localization (item 13, article 15), the card's links in the "explorer" mode (article 11), the question's submission number, the remembered route, «Назад» after manual zoom-out, thresholds via 1000/60, where each writing criterion is checked, the whole sky snapshot. Third pass: the reveal of the star (§112, clarification 22, criteria 1 and 4, the open question about the option); localization in more detail (§114: what lives in the locale, the linter rule); writing checks — on `product-test-write` with the copy `atlas_try` (the backend session's answer). Fable check: the phone — on `product-test-phone`, criterion 4 without frames, the table rows and the order of clarifications. The author's choice (§115): the reveal — option B of probe 025; the soft setting B′ — the assistant's choice (clarification 22, criterion 4); open question 1 closed. The author's phone — iPhone (§116): clarification 17 — the latest iOS 26.x, Android not checked, Safari risks (corrected after Fable's check: about 26.4, the volume 192³, `timestamp-query`) | approved (§117) |
