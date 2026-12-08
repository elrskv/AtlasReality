# Probe 017 — the service: question, route, knowledge, trail

- **Date:** 8 December 2026
- **Status:** open; the author has looked (§62): "the PoC seems to have proven itself. I like it". This does not approve the details; the code is one-off
- **Question:** does the table schema fit a .NET service, and does the accepted sky work on live data instead of a prepared file.
- **Russian version:** [`017-service-skeleton.ru.md`](017-service-skeleton.ru.md)

The basis is the author's words (discussion 2, §50): "we can start writing the service", "let's do it in PoC mode", "don't worry about clean code".

Number 016 is taken by a probe on the rule for concepts that has been started (`prototype/tools/probe_concept/`, not finished).

## What was done

A service on .NET 11 and PostgreSQL: `prototype/service/Atlas.Service/`. One project, about 600 lines, hand-written queries, the database builds the JSON. The code is one-off and lives in `prototype/`, not in `src/`: there is no spec for it.

| Address | What it does |
|---|---|
| `POST /api/questions` | A question → the AI writes the answer, the route and three follow-up questions → the names are reconciled with the base → everything is stored |
| `POST /api/questions/{id}/ask` | The same for a question suggested after an earlier answer |
| `POST /api/knowledge/{id}/card` | The card of a knowledge, the mixed way: up to a hundred candidates from the article, the AI picks 6–8 links and may add its own; description, links, claims, reconciliation |
| `GET /api/knowledge/{id}`, `/api/search`, `/api/questions` | Reading |
| `POST /api/trail`, `GET /api/trail` | A flight: always into the trail of the session; into the database — one row per star, on the first arrival |
| `GET /api/seed`, `/api/seed/node/{id}` | Data for the sky: everything at start and one knowledge on arrival |

- **The sky is the page of probe 015, version 3**, accepted by the author (§47), moved into the service and fed from the database: `http://127.0.0.1:5080/`. Added: a field for a question, the trail, a card by the AI on a button (the author's decision, §53), knowledge loaded as the traveller flies, follow-up questions in the answer window. The look is unchanged.
- **The AI** is the `claude -p` command on the subscription, model Sonnet (probe 001). It is not in PATH: the service finds the one inside the Claude application by itself; the author signed it in to the subscription. To test without it there is a `replay` mode: the answer is read from a file.
- **Dry run.** The `dry=true` parameter of the writing addresses and `?dry` of the page: everything runs, the transaction is rolled back. The setting `Atlas:ForceDry=true` turns it on for a whole instance: such an instance cannot write to the database, and the service is tested on it (ports 5081 and 5082).
- **Name reconciliation** is a cut of the rule of §41, without the author and without a model: the exact name in both layers; several matches or a disambiguation page — the one linked to the neighbours in the route or the card is chosen; not found — a knowledge "outside the registry" is created. A match that rests only on a Wikidata alias is accepted when a neighbour links to that knowledge; otherwise the name is treated as new (§58).
- **The trail lives in the session, not in the database** (the author's decision, §52): the flights in order are kept in the ASP.NET Core session over `IDistributedCache`, in memory for now; Redis later is one line of configuration. The database keeps only the first opening of a star: which stars are lit must not depend on the sitting, a restart or the device. After a page reload the traveller stands where they stopped.
- **The database from the host.** The database container publishes no port. A container `atlas-pg-port` runs next to it and serves the database on `127.0.0.1:5433`, to this PC only. The database container is untouched. The image was already on the disk; nothing was downloaded.
- A backup of the author's layer was taken before the work: `data\backup\atlas_probe-author-20261208-0627.dump`.
- **Areas and moving** (the author's words, §59). The service returns the large areas of a knowledge (`draft.area`) and up to four area nodes (`draft.area_tie`); the sky shows them above the name of the star, in the card, at a constellation and at a way out of the fog. One can walk across the sky: the right mouse button with a movement (the author's words, §61) or two fingers shift the sky, keys W A S D R F walk, a pinch and the wheel at the nearest distance walk forward, the ⌖ button returns the view. The scheme and the look are hypotheses (`concept/design-01-game-design.en.md`, §13). The service writes nothing new to the database for this.

Run: `bash prototype/service/tools/pg_port.sh` (once), then `dotnet run --project prototype/service/Atlas.Service`.

## What was found

- **The schema fits the service with no changes.** All thirteen tables of the author's layer are read and written as they are.
- **The sky works on live data.** Six questions and five visited stars came from the database; a flight beyond the edge of the former concept loads the knowledge on the fly.

| Measurement | Time |
|---|---|
| Sky data at start (6 questions, 35 knowledge in full, 320 in brief) | 0.7 s |
| One knowledge on arrival | 0.02 s |
| The card of a knowledge from the database | 0.01 s |
| Search by the beginning of a name | 0.1–0.3 s |
| A whole question, with the AI: the answer, a route of 7 steps, three follow-up questions (two runs) | 7.1 and 7.7 s |
| A whole card, with the AI: the description and 8 links (one run) | 7.2 s |
| Storing a question with a route of 7 steps, without the AI time | 0.1 s; 1.4 s when the route has an ambiguous name |
| Storing a card with 7 links, without the AI time | 0.08 s |

- **Real generation works.** The question "Почему бывают приливы?": of the 7 route steps 4 were found exactly, 2 by a synonym ("Закон всемирного тяготения" → "Классическая теория тяготения Ньютона"), 1 ambiguous name was settled by its neighbours. The card "Свет": all 7 mentions in the description and all 8 links were found; 7 links came from the article, one the AI added on its own ("Фотосинтез"). No new knowledge was created. This is three times faster than the 22 seconds of probe 001 — that included the second verification pass, which is absent here.
- **Reconciliation on two recorded answers:** of the 7 route steps 5 were found exactly, 1 by a synonym ("Залив Фанди" → "Фанди"), 1 was ambiguous ("Сизигия") — "Сизигия (астрономия)" was chosen by its links to the neighbouring steps. Of the 7 links of the card 2 were found by a synonym ("Приливный захват" → "Синхронное вращение", "Тензор Римана" → "Тензор кривизны"). No new knowledge was created.

## What the probe did not show

- **Stability of generation.** Three runs; the spread of time, the share of format failures and the share of the subscription limit were not measured.
- **Writing to the database.** Every check, real generation included, was a dry run: the database still holds 6 questions, 10 descriptions, 76 links, 5 visits. Committing the transaction of a question was exercised later: the author asked the question "Россия" from the phone and it was stored with a route of seven steps. Committing the transaction of a card was not exercised for real. The first opening of a star was written once — by the assistant's mistake, a click on the sky in working mode; the row was removed after a backup of the author's layer.
- **The second verification pass by the AI** is not written: a card stays at the step "created by AI".
- **The full reconciliation rule:** there are no candidates by link text and by spelling, and no AI as the judge "same, close or new". A name that is not found exactly becomes a new knowledge at once — duplicates are possible.
- **The kind of a knowledge** is empty in the registry: it lives only in the schema of probe 013 so far.
- **The phone.** The author tried to open the atlas from a phone and could not. There were two causes: the service listened on `127.0.0.1` only — fixed, it now listens on every address of the PC; the Windows firewall lets no incoming connections in — the rule is added by `prototype\service\tools\open_for_phone.ps1` (port 5080, from the home subnet only; the network category is not changed). The author allowed the assistant to run the script (§54) and confirmed the Windows prompt for administrator rights: the rule is added. After that the sky opened on the author's phone; whether it is comfortable to use there the author has not said.
- **Many questions.** The sky has places for 18 questions; after that the constellations start to crowd each other. The rule of placement is the author's to set later.
- **Working offline:** the page takes three.js from an external address.

## A check by a tester agent

At the author's request (§55) a separate agent tested the service: 91 actions, 18 minutes, eight calls to the real AI. It worked on instances with `Atlas:ForceDry=true` and wrote nothing to the database; it did not touch the working instance. The assistant re-checked every finding listed as fixed, before and after the fix.

**Fixed:**

| Finding | Before | After |
|---|---|---|
| Writing from another site | Any page open in a browser in the home network could trigger the generation of a card or a question: addresses without a request body were accepted from any site | A writing request from another site, and a request under a foreign host name, get 403 |
| Messages under the window | "The AI is answering…" and "It did not work…" were drawn under an open window: when the AI failed, the person saw nothing | The message is above the window |
| Double flight | A double press on a star that was still loading sent the flight twice; two simultaneous requests could store the opening of a star twice | One press is one flight; the opening is stored under a lock on the star |
| A question with no steps | A question none of whose steps was found in the base blacked out the sky until a reload | An empty route from the AI is a 502 error; such a question does not reach the sky |
| Bad input | A parent question that does not exist, a null character, an emoji at the cut gave 500, the first two after a paid AI call | 404 before the AI is called; control characters are removed; a question longer than 1000 characters is 400 |
| Search `%%%` | A scan of every name, 13 seconds per request | An empty answer at once |
| AI calls | Any number of processes at a time | No more than two, the rest wait |
| A flight to a knowledge that does not exist | Accepted in a dry run, would be 500 in working mode | 404 in both; a dry run goes the same way and is rolled back |
| Small things | The first paragraph was cut mid-word; the "Ask" button looked like text; the hint promised 20 seconds | Cut at a word with an ellipsis; the button is a button; 10 seconds |

**Fixed later, on the author's word (§58) — a wrong link through a Wikidata alias.** In the card "Вращение Луны" the AI named the lunar day, and reconciliation led the link to "Титхи (единица времени)": in the registry that name exists only as a Wikidata alias of an article on the Hindu calendar. One wrong link out of sixteen in two real cards. The cut rule accepted a single match with no check.

- **The rule:** a match that rests only on a Wikidata alias is accepted when a neighbour in the route or the card links to that knowledge; otherwise a new knowledge is created. The rule is the assistant's choice (§41); the author can cancel it.
- **A link back does not count.** "Титхи" itself links to "Луна" and "Солнце", so a check "linked to the neighbours" in either direction would have let the error through.
- **The check** is a dry run on a recorded answer: in the card "Луна" the name "лунные сутки" became a new knowledge; "импактный кратер" and "моря и океаны Земли" were found as "Ударный кратер" and "Мировой океан" — the article "Луна" links to both.
- **Not measured:** how many correct aliases the rule will reject. A rejected alias gives a duplicate knowledge; it is marked and merged later. The registry has 180 thousand names (3.6%) that rest on a single Wikidata alias.

**Fixed later, on the author's word (§60) — two findings that got in the way on a phone.**

- **A dropped connection during the wait** (the phone screen went dark) cancelled the request and lost the AI's answer. Now a question and a card are finished and stored without the connection, and the page looks for the stored answer for 45 seconds instead of reporting a failure. Checked: the connection was dropped at the second second, the AI finished the card in 8.9 seconds.
- **"Back" was not written to the trail**, so after a reload the traveller stood at the last star they flew to. Now a return to another star is a flight in the session trail too.
- **Not checked:** a real phone with a dark screen and a real write after a drop — the instance used for the check cannot write.

**Not fixed — a decision is needed, or it is a property of a PoC:**

- **There is no login.** Any device in the home network can ask questions, write cards and light stars: this is intended for the author's version, but there is no protection other than the firewall rule.
- **Constellations opposite each other.** Questions 1 and 4, 2 and 5, 3 and 6 stand on opposite sides of the sphere: the stars of one are seen and pressed through the other. It was the same in the accepted concept (probe 015).
- **The session trail:** with dozens of simultaneous flights some are lost.
- **A card can be requested for a list or a disambiguation page** — only by a direct request, the sky has no such button.
- At a width of 375 points the top line overlaps the "Back" and "Atlas" buttons by about 5 points. The author: "this is not the responsibility of the service" (§60) — a matter of the page's design.

**What the tester could not check:** a real write to the database, real finger touches, the smoothness of flight, failures of the AI itself (a timeout, non-JSON), a real phone.

## Differences from the concept the author will see

- In the concept 34 stars had cards and links written for the concept and never stored in the database. On the service these stars show the first paragraph of Wikipedia and ways "out of the fog" until the author asks for the card with the button.
- There is no "Start over" button: the trail lives in the database, not in the browser.
- The former concept page stays as it was: `prototype/design/`.

## What goes into the spec

- The "question" and "card" flows are one AI call and one transaction each.
- The dry run as a way to check writing flows on the real database.
- The sky receives knowledge as the traveller flies, not as one file.
- The draft needs an index for search by the beginning of a name and the links of disambiguation pages: both cases are scans now.
