# Why the sky feels chaotic and how to make it clear

- **Date:** 27 December 2026
- **Status:** a study and a proposal by the assistant. Everything here is a hypothesis; the author has decided none of it. One choice is needed from the author — section 6
- **Basis:** the author's words (discussion 2, §192): «сейчас все выглядит немножко хаотично… Мне лично неудобно. Там все накапливается, мешается, не структурировано все»
- **Russian version:** [`sky-clarity.ru.md`](sky-clarity.ru.md)

## 1. In short

- The sky has no notion of "now". The constellations of every question ever asked are drawn equally bright and never leave. A new answer is laid over the old ones.
- The three camera distances (star, constellation, sky) differ only in scale. The buttons and labels are the same at all three.
- An old question cannot be recalled: the question's text is nowhere on the sky, and the answer window opens only for the last answer.
- The same thing is shown several times: the star's name, the links.
- Three directions are proposed. Each answers "what is the main thing right now" differently: the question, the distance, or the time. I recommend the first — "The expedition in focus".

## 2. How I looked

- The sky's code: `src/sky/src` (revision `f03df01`).
- Screenshots: the sky on the stand-in service (`--mode stub`, port 5195), headless Chrome. PC — 1600×900, full tier. Phone — 390×844 with touch, `?tier=simple`. The working database and `product` were not touched.
- The session: entering a sky with three earlier constellations, three new questions, flights along a route and aside, a card, «Связи», the «атлас» mode, pulling the camera back. Then the same sky on the phone and one more question.

What the screenshots do not prove:

- The stand-in has 32 invented stars and every route runs over them. The ribbons cross more often in the shots than they will in the author's base. The cause of the crossings is the same: a star shared by two questions keeps its place, and the ribbons of all routes are equally bright.
- The phone is Chrome's emulation, not Safari on an iPhone.
- The meter panel is hidden in the shots: it comes with `?debug`, which is needed to drive the page.
- The message line and the session's trail were not caught in a frame; they are described from the code.

## 3. What accumulates on screen

"Leaves by itself" means the author does nothing for it.

| What | When it appears | When it leaves | What it costs on screen | Where in the code |
|---|---|---|---|---|
| Constellations of past questions: stars and route ribbons | On entry, all at once | **Never** | Every ribbon is warm, with running lights, like the current question's. At a star, ribbons of other routes cut across the screen ([PC 3](sky-clarity/pc-03-new-answer-over-old.png), [PC 7](sky-clarity/pc-07-third-question.png)) | `game/journey/journey.ts` (batch `sky`), `game/sky/linkSet.ts` (`routeLinks` walks every constellation) |
| Stars: a visited one burns, an unvisited one is dimmed | A visited one — from the first arrival | **Never** | Two states. There is no "star of the current question" state | `game/sky/stars.ts` (`kindle`), `engine/core/look.ts` (`dimBrightness`) |
| The session's trail: ribbons of flights aside from the route | With the flight | Only with a page reload | A pale ribbon standing still | `game/journey/trailMarks.ts` (batch `trail`) |
| Ways of the current star | On arrival: three («исследователь») or all («атлас») | On leaving, by themselves | Three stars with ribbons and names | `game/journey/waysView.ts` (batch `ways`) |
| «Другие пути» | On the button | The next three replace the previous | Nothing beyond three | `game/sky/ways.ts` |
| The «Связи» show | On the button in the knowledge window | Escape, «Назад», a tap on the empty sky | A fourth way to see the same links | `game/card/linksShow.ts` |
| Star names | At once: the current star, the route's stars, the ways (up to 16 on PC, up to 6 on the phone) | When the star changes; none at the whole-sky level | The number is bounded. But stars of other constellations in the frame have no names, and on bright gas the names cannot be read ([PC 6](sky-clarity/pc-06-links-on-bright-gas.png)) | `game/labels/starLabels.ts`, `labelLayout.ts` |
| The plate of the star under the cursor or after a tap | Hover, first tap | When the cursor leaves | One | `game/labels/labels.ts` |
| Areas at constellations | At the whole-sky level | While the camera is far | One per constellation. They repeat («Физика» twice), stack in a column, and do not name the question ([PC 8](sky-clarity/pc-08-whole-sky.png), [phone 4](sky-clarity/phone-04-whole-sky.png)) | `game/labels/labels.ts` (`areaLabels`) |
| The top line: «Назад», area and star name, ⌖ | Always | **Never** | The star's name is written twice: at the top and under the star. At the whole-sky level the line still names one star | `ui/shell/TopBar.tsx` |
| The buttons at the bottom: «Читать», «Дальше по маршруту», «Другие пути», «Спросить», «Ответ», the modes | Always | **Never** | Up to seven buttons. On the phone — three rows, the bottom quarter of the screen. At the whole-sky level «Читать» is still there | `ui/shell/mount.tsx` (`Dock`), `ui/sky/WaysButtons.tsx` |
| The «ИИ отвечает…» sign | When the question is sent | After the constellation has shown itself | A plate in the corner | `ui/answer/QuestionWindow.tsx` |
| The answer's fog and the reveal | While the AI answers | By itself: it spreads along the route in a few seconds | The reveal runs over the earlier constellations ([phone 1](sky-clarity/phone-01-reveal.png)) | `game/reveal/` |
| The answer window | Only on the «Ответ» button | «Закрыть» | Only the last answer, and only in this tab ([PC 4](sky-clarity/pc-04-answer-window.png)) | `api/lastAnswer.ts`, `ui/answer/AnswerButton.tsx` |
| The card window | Double click, «Читать» | × | The links are named up to four times: words in the text, the «Связи» button, the «Связи» list, the «Области» buttons ([PC 5](sky-clarity/pc-05-card.png)) | `ui/card/CardWindow.tsx` |
| The message line | The end of a card's writing, a failed flight | About a card — after 8 seconds; about a flight — on a touch or the next flight | One line | `game/card/notices.ts` |
| The ring over a star and «пишется…» | While the AI writes a card | With the answer | One ring per star | `engine/card/writingRing.ts` |

What the table says: everything that belongs to the current star leaves by itself and is bounded in number. What does not leave belongs to the past: constellations, burning stars, the trail. And the panel of buttons does not leave, because it does not know how far the camera is.

One question on an empty sky looks clean: [PC 1](sky-clarity/pc-01-first-question.png). The chaos comes with the third or fourth question.

## 4. What of this is clutter, and why

1. **There is no "now".** Past constellations compete with the current one for attention: the same brightness, the same running lights. At a star of the current route there are five or six ribbons in the frame, and only one of them is its route ([PC 7](sky-clarity/pc-07-third-question.png)). Entering the sky shows ribbons without a single word ([PC 2](sky-clarity/pc-02-returning-sky.png)).
2. **Nothing leaves.** The past has neither a lifetime nor a "put away" gesture. The sky can only grow.
3. **The distances do not differ in meaning.** The accepted game design ([section 5](../concept/design-01-game-design.en.md)) promised three levels: the sky — all expeditions, the constellation — one question, the star — one knowledge. In the product it is the same set of things at a different scale. From afar the constellations merge into a tangle while the panel still offers «Читать» ([PC 8](sky-clarity/pc-08-whole-sky.png)).
4. **History cannot be recalled.** The question's text is nowhere on the sky. Which constellation came from which question cannot be told. The answer to the question before last cannot be opened, though the service keeps it (`GET /api/questions/{id}`). The game design promised a line "step and question" and a count "3 of 6" — they are not there.
5. **Duplicates.** The current star's name — twice. The links — in four ways: three ways, «атлас», the «Связи» show, the list in the card.

### PC and phone

| | PC (full tier) | Phone (simple tier) |
|---|---|---|
| The main trouble | Ribbons of other routes, and gas on which names cannot be read | The same ribbons on a narrow screen take almost the whole sky ([phone 2](sky-clarity/phone-02-star.png)) |
| Names | Up to 16 ways, hard to read on bright gas | Up to 6 ways; the name at the top runs into stars ([phone 1](sky-clarity/phone-01-reveal.png)) |
| Buttons | One row at the bottom, out of the way | Three rows, the bottom quarter of the screen |
| Finding out what a star is | Hover | Tap — a separate action for every star |
| The whole-sky level | A tangle in the middle, emptiness around | A tangle and four areas in a column ([phone 4](sky-clarity/phone-04-whole-sky.png)) |
| Windows | The window covers the middle, the sky shows at the sides | The window covers almost the whole sky ([phone 3](sky-clarity/phone-03-card.png)) — fine, it reads well |

The phone has no hover, so everything that on PC is "visible if you point at it" costs a tap there. Hence a rule for any direction: on the phone the excess must be removed, not hidden behind hover.

## 5. Three directions

Each answers one question: **what on the sky is the main thing right now.** Everything else follows from the answer.

| | A. The expedition in focus | B. Three heights | C. Tonight's sky |
|---|---|---|---|
| The main thing now | The current question | Whatever belongs to this camera distance | What happened in this session |
| What stays bright | One constellation — the current one, and the session's trail from it | At a star — the star and its ways; at a constellation — one constellation; at the sky — the questions' marks | The questions and flights of this session |
| What fades | The other constellations: stars become dim points, no ribbons | Whatever is not for this distance is not drawn at all | Everything older than the session: stars dim, ribbons go |
| Focus and context | Focus — the question; context — the "sleeping" sky around | Focus and context change with height | Focus — today; context — a dim memory |
| History | At the whole-sky level every constellation has a plate with its question; press it — it wakes, its answer can be opened | The whole-sky level is the journal: one mark per question | A "remember" gesture: the whole sky lights up for a few seconds |
| Tidying | By itself: with a new question the previous constellation falls asleep | By a gesture: pull back — the details fold | By itself, by time |
| Phone | The same view, no new gestures | Gains the most, but the pinch becomes the main gesture | Needs a new gesture (long press) |
| Reference in games | The active quest in The Witcher 3 and Skyrim: the map knows everything, the path is drawn only to the tracked one. The plotted route on Elite Dangerous's galaxy map | Strategic zoom in Supreme Commander, Stellaris's galaxy map: icons from afar, detail up close | Fog of war in strategy games: what was seen before is grey, only what is in sight now is bright. The scanner pulse in Death Stranding |
| Cost in code | Small to medium. Layers `game` and `ui`, a little `engine`. The service does not change | Large. A new drawing of a constellation as a mark, three sets of labels and buttons, transitions between them | Medium. Needs the question's date in the sky snapshot (a change of the B001 contract) or ordering by question number; a new gesture |
| The main risk | The author wants to see two questions at once — the second must be woken by hand | Everything rests on the borders between heights: things "vanish" when the height changes, and a wrong border shows at once | It hides what the author himself gathered. It argues with the pillar "the sky grows over weeks" |

### A. The expedition in focus

The sky gets the notion of a **current expedition** — the question whose route the author is walking. Its constellation looks as it does now: warm ribbons, lights, names. All other constellations fall asleep: their stars stay in place as dim points (visited ones a little brighter), with no ribbons between them. The sky still shows how much the author has walked, but the lines on screen belong to one question only.

A new question — the previous constellation falls asleep before the author's eyes (the reveal in reverse), the new one comes out of the fog. If the route passes through a star of an old question, that star wakes with it — one sees the questions have grown together. A turn aside by a way leaves its trail ribbon until the end of the session.

History is kept by the whole-sky level: instead of areas, the constellations carry short plates with their question. Press a constellation — it becomes current, the camera flies to it, and «Ответ» opens its answer. No separate screen with a list of questions is needed.

Cost: `game/sky/linkSet.ts` (ribbons of the current route only — `RouteChoice` already picks it, and the names follow it), a third brightness state of a star in `engine/stars`, question plates instead of `areaLabels`, picking a constellation by a press, reading an answer by the question's number (the service has the address). A new version of F001; the service is not touched.

What it costs the author: two questions cannot be compared at a glance. Softened by the stars two questions share, and by waking a sleeping constellation with one press.

### B. Three heights

What the game design promised, taken seriously: every camera distance has its own set of things and its own buttons.

- **Star.** Only it, its ways, the step back and the step forward along the route. Nothing else.
- **Constellation.** One question whole: stars with names, the walked part a solid ribbon, the part ahead dashed, the question and "3 of 6" at the top. Neighbouring constellations are ghosts.
- **Sky.** Every constellation folds into one mark with the question's title and the area's colour. No ribbons. Of the buttons — only «Спросить».

Tidying is pulling the camera back: nothing is removed, the far folds. It is the most game-like and the best-looking option, and it gives the phone the most.

The cost is large: the constellation's mark is a new drawing in `engine`, the labels and the panel come in three variants, the transitions must be smooth. Above all it rests wholly on the borders between heights. If a border stands in the wrong place, the wrong thing vanishes from the screen.

### C. Tonight's sky

The sky shows the session: what the author asked and flew today. Everything older dims by itself: after a day the ribbons go, the stars remain as a dim memory. The old comes back in two ways: a new route passes through an old star — it lights up; or the "remember" gesture (a long press on the empty sky, a key on PC) — the whole sky lights up for a few seconds and dims again.

It is the direct answer to "everything accumulates": there is nothing left to accumulate. No data is lost — only the display changes.

What it costs the author: he did not choose what to put away — time did. Yesterday's question he meant to return to is already dim. The game design's pillar "the long loop: the sky grows, constellations grow together" is seen only during the pulse. It needs a new gesture, and F001 introduces none.

## 6. What I recommend

**Direction A, with one thing taken from B: question plates at the whole-sky level and a panel of buttons that follows the height.**

- It hits the main cause from section 4 — past constellations on a par with the current one — and costs the least.
- It argues with no accepted decision: "a question lights the sky", "choice does not press", the whole graph is never shown at once (article 6), the author is not asked all the time (article 12) — the tidying happens by itself.
- It is the same on the phone and on PC, with no new gestures.
- It rests on what the code already has: the current route is picked by `RouteChoice`. BUG-024 (minor) is open there and is already assigned to the next version of F001 (§192) — to be fixed together.
- B can be grown out of A later: A closes nothing for it. C is the reserve move, if after A the sky still feels crowded.

**One question to the author:** A, B or C — or A with the additions, as recommended.

### Worth doing whatever is chosen

Small things that do not depend on the direction and remove the duplicates:

- the current star's name — once (under the star); the top line shows the question and the step: «Почему небо голубое · 3 из 6»;
- the panel of buttons knows the height: at the whole-sky level there is no «Читать» and no «Дальше по маршруту»;
- on the phone the bottom buttons stand in one row;
- a backing under the names, so that they read on bright gas;
- in the card the links are named once: the list, without separate «Области» buttons for the same knowledge.

## 7. What next

1. The author chooses a direction.
2. A probe in `prototype/` — what is judged by the eye goes as a probe (article 20): a sleeping constellation, falling asleep on a new question, question plates. On the stand-in, with pictures for the author.
3. After the probe — a new version of F001 by the usual order: draft, clarify-check, approval.

## 8. Check against the constitution

- Article 5 (a game, not a web page): all three directions work by the scene's means — brightness, ribbons, the camera. No side panels, tabs or lists.
- Article 6 (the whole graph is never shown at once): A and C show less than now; B shows as much, but in parts.
- Article 12 (the author is not asked all the time): the tidying in A and C happens by itself; in B — by the usual camera gesture.
- Article 14 (the author's layer only grows): no direction deletes data; only the display changes.
- Article 26 (the phone — the simple tier): none asks new graphics of the phone.
- Article 7 (game mechanics are out of version 1): no rewards, scores or collections. "3 of 6" is a place on the route, not a score; it was already in the accepted game design.

## Screenshots

| File | What it shows |
|---|---|
| [`pc-01-first-question.png`](sky-clarity/pc-01-first-question.png) | The first question on an empty sky, the cursor on a way: clean |
| [`pc-02-returning-sky.png`](sky-clarity/pc-02-returning-sky.png) | Entering a sky with three earlier constellations: not a single word |
| [`pc-03-new-answer-over-old.png`](sky-clarity/pc-03-new-answer-over-old.png) | A new answer of 12 steps laid over the earlier ones |
| [`pc-04-answer-window.png`](sky-clarity/pc-04-answer-window.png) | The answer window |
| [`pc-05-card.png`](sky-clarity/pc-05-card.png) | The card: the links named four times |
| [`pc-06-links-on-bright-gas.png`](sky-clarity/pc-06-links-on-bright-gas.png) | The «атлас» mode on bright gas: the names cannot be read |
| [`pc-07-third-question.png`](sky-clarity/pc-07-third-question.png) | The third question: ribbons of other routes through the current star |
| [`pc-08-whole-sky.png`](sky-clarity/pc-08-whole-sky.png) | The whole sky: a tangle, areas in a column, the star's buttons still there |
| [`phone-01-reveal.png`](sky-clarity/phone-01-reveal.png) | Phone: the answer's reveal over the earlier constellations |
| [`phone-02-star.png`](sky-clarity/phone-02-star.png) | Phone: at a star, three rows of buttons |
| [`phone-03-card.png`](sky-clarity/phone-03-card.png) | Phone: the knowledge window |
| [`phone-04-whole-sky.png`](sky-clarity/phone-04-whole-sky.png) | Phone: the whole sky |
