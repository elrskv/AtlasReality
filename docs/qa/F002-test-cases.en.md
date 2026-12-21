# F002 card in the sky: test cases

Tester's cases for spec F002 1.0.1 (branch `claude/card-frontend-2aca7d`). **Written in blind mode (journal §159): nothing here has been run.**

## Setup

- Writing cases: `qa-write` 5190 on a freshly reset `atlas_qa`; dry and read cases: `qa-replay` 5191.
- Each criterion on PC and in phone mode (touch, 393×852). Headless Chrome over CDP: real touch and mouse input, no visible window needed.
- Stars by letter: F002 clarification 16; names from `src/Atlas.Tests/replay/README.md`.
- AI calls are counted in `atlas.generation` on `atlas_qa`.

## Criteria

| ID | Crit. | Action | Expected |
|---|---|---|---|
| S-01 | 1 | Open the window of a star without a card: double click, long press, «Читать»; also of a star not stood at | Article start, «карточки пока нет», «Написать карточку»; a star with a card has no button |
| S-02 | 2 | Press the button on A, close the window | Ring closes into the star over about `cardWritingP50Seconds`, then the star stays tense; «пишется…» under the name; rotation, flights, windows work |
| S-03 | 2 | Press on J while A writes | Both «пишется…», each with its own ring |
| S-04 | 3a | Window closed when done | Blast, flash, «Карточка „…“ написана · Читать» for 8 s; «Читать» opens without flying; one paragraph, claim lines, status words except for established, «создано ИИ · ждёт проверки» |
| S-05 | 3b | Standing at the star | Ways replaced by the card's; «Другие пути» pages by three; «атлас» shows all |
| S-06 | 3d | Window open while writing | Text replaces the wait in place; no status-line message |
| S-07 | 4a | F with `verify-fixes`, window open | Label becomes «создано ИИ и проверено им же», text updates, dropped link leaves window and sky, «Проверка ИИ поправила» lists the lines; no reload |
| S-08 | 4b | H | «создано ИИ», no suffix |
| S-09 | 4c | L then M (120 s each) | M keeps «ждёт проверки» about 4 min and updates by itself |
| S-10 | 4d | N | No ways, no «Другие пути», hint «путей нет — „Назад“ или „Ещё“ в карточке» (without «Ещё» once used) |
| S-11 | 4e | `DailyCap=0`, write; restart with 20 | «в очереди на проверку»; the open window shows the result within 10 min |
| S-12 | 5a, 5b | Press a way; press a star word | Flight, window closes |
| S-13 | 5c | Write a card to a star never visited | Dim again after the flash |
| S-14 | 6a | K: press, wait for `cardWriting`, reload | «пишется…» again, card appears; one `card` call |
| S-15 | 6b | Hide the tab over 200 s while writing | Card present on return (60 s answer: hide 210 s) |
| S-16 | 6c | Network off 10 s during the search | Search goes on, card appears |
| S-17 | 7 | D | Service text in window and status line, «Повторить», ring fades with no blast; retry brings the card |
| S-18 | 8a | `?dry`, write | «пробный прогон — карточка не сохранена»; gone after reload |
| S-19 | 8b | Read-only instance, no `?dry` | The same |
| S-20 | 8c | E in a dry card | The link to the unknown knowledge is dim, not pressable, no way in the sky |
| S-21 | 8d | `?dry`, saved card: «Ещё» | No write button, no dry mark on the card; second paragraph «пробный прогон — продолжение не сохранено»; no «Ещё»; after reload one paragraph and «Ещё» |
| S-22 | 8e | Read-only, no `?dry`: press and reload at once | «пишется…» no longer than 10 s, button back, no message |
| S-23 | 9a | Phone mode | Long press opens, button takes a tap, text and claim lines readable without zoom |
| S-24 | 9b | Screen off during a dry write | Connection held: card in the window; lost: no card, no «пишется…», button back |
| S-25 | 9c | `?meter`, «Замер 15 с» with the ring and with the tense star | Within F001 limits |
| S-26 | 9d | `WEBGL_lose_context` while writing | Message and «Перезагрузить»; window works; saved card found after reload |
| S-27 | 10 | Read new strings | All from `ui/locales/ru.ts` |
| S-28 | 11a | P: «Ещё» | «ИИ дописывает…», ring; second paragraph not longer than the first; new links last; no «Ещё» after |
| S-29 | 11b | Reload during «ещё» | Paragraph appears after the search |
| S-30 | 11c | Q: «Ещё», reload | «карточка не дописана», «Повторить»; first paragraph stays |

## Beyond the criteria

| ID | From | Action | Expected |
|---|---|---|---|
| S-40 | clar. 3 | Double click and double tap on the button | One `POST`, one wait |
| S-41 | clar. 3, 7 | Write the same star from a second tab | The second tab gets 409 or sees `cardWriting`: a wait, no error, no button |
| S-42 | clar. 5 | Press with the network off | Non-dry: search; dry: «нет связи с атласом» and «Повторить» |
| S-43 | clar. 5 | Old `GET` answered after the `…/more` answer | The second paragraph is not erased (also in `game` tests) |
| S-44 | clar. 10 | Star words next to each other, at a paragraph end, after «ещё» | Each underlined run matches its word |
| S-45 | clar. 13 | Scrolled window when a check result arrives | Scroll position stays; focus moves to the title if its button vanished |
| S-46 | clar. 14 | Dry card with no way with a target | The star keeps its old ways |
| S-47 | clar. 19, BUG-016 | After the card: tap a way name, turn the sky, tap the old spot | No flight to a stale star |
| S-48 | clar. 20 | Tab hidden | No polling in the network log; one request on return |

## For the author

The look of the ring, the tense star and the blast against probe 028 variant Г; vibration; the real iPhone.

## Run log 1 (stub)

15 Dec 2026, the card frontend's own `sky-stub` on 5173 (branch claude/card-frontend-2aca7d, the build the frontend runs), headless Chrome, 1600x900 and 375x812, `?debug`. Not a QA deploy: the stub's state is in memory and was shared, so a scenario star runs once.

| Check | Result |
|---|---|
| 1 ring, counter, label note, new ways | PASS: «Написать карточку» → «ИИ пишет карточку… N с · обычно около 8 с», ring drawn over the star, «пишется…» under its name; «Другие пути» grows |
| 2 window closed at the end | PASS: «Карточка «Длина волны» написана · Читать» after the 60 s card |
| 3 failure | PASS: Закат — reason and «Повторить» in the window, then the card; Солнце «Ещё» — «Карточка «Солнце» не дописана: ИИ не написал продолжение.» with the window closed |
| 4 reload during writing | PASS for the writing found again (Оптика, 20 s: «пишется…» after reload, finished). The failure-after-reload line (no doubled reason) not run |
| 5 ?dry | PASS: storage 0/0; card `POST …?dry=true`; «пробный прогон — карточка не сохранена»; trial «Ещё» shows «пробный прогон — продолжение не сохранено», no «Ещё» button after |
| 6 window | PASS: star words underlined, link status marks (теория, гипотеза, толкование), marks «создано ИИ · ждёт проверки» then «создано ИИ и проверено им же»; simple tier and 375x812 draw the card |
| Watch item (focus on the notice's «Читать») | Not reproduced in two tries, mouse click on «Спросить» with the failure line on screen: the field took the text |
| Open question | After the successful «Повторить» on Закат the failure line «Карточка «Закат» не написана…» was still on screen 3.5 s later; I did not wait out its end. Needs a stub restart to repeat |
| Not run | 7 (the loader page and frame cost), the check scenarios Лист, Хлоропласт, Нить знаний, Призма, «Ещё» slow, the page-star case (needs the real service after both streams are in main) |

## Run log 2 (stub restarted, d55e90b)

| Check | Result |
|---|---|
| Нить знаний: the check drops every link | PASS: «ПРОВЕРКА ИИ ПОПРАВИЛА · Ни одна связь не подтвердилась, все сняты.», no «СВЯЗИ», mark «создано ИИ и проверено им же» |
| Призма: deferred | PASS: «создано ИИ · в очереди на проверку» |
| Хлоропласт: the check fails | PASS: the mark stays «создано ИИ» (no «проверено»), ways stay |
| Солнце: «Ещё» failed, reload during it | PASS: after the reload the line reads «Карточка «Солнце» не дописана» once, no doubled reason, gone after about 10 s |
| Закат retry (stale failure line, fixed in d55e90b) | Not verified: the stub gave the question another route on later asks (Закат was not in it), and no other path reached the star |
| Лист, Радуга | Not run: Лист and Радуга were not reachable (their stars were not on screen by any path I could drive); the stub's state also carried my earlier writes |
| Criterion 7 (loader page, frame cost), the page-star case | Not run |

Criterion 7 (headless Chrome, `/dev/loader/` on the stub, d55e90b): frame 3.6-3.8 ms and render cost 0.27-0.83 ms over `?tier=simple&answer=10`, `&answer=fail`, `&at=0.5`, `&dim` and the full tier `?answer=10` (0.58 ms). The ring and star draw; the reference `docs/probes/img/028-d-strip.png` is not in main, so the look against it is the author's to judge (screenshots kept by the tester only).

## Run log 3 (stub restarted again, d55e90b; stars reached by asking the suggested questions)

| Check | Result |
|---|---|
| Закат: 502, then «Повторить» | PASS: the failure line «Карточка «Закат» не написана…» is gone after a successful retry (the d55e90b fix), the card is shown |
| Лист: the check corrects and drops a link | PASS: «Дата здесь указана неточно» becomes «…уточнена», «ПРОВЕРКА ИИ ПОПРАВИЛА · Неточная дата в конце текста уточнена. Одна связь не подтвердилась и снята.», mark «проверено им же» |
| Радуга: «Ещё» 20 s | PASS: «ИИ дописывает карточку… N с · обычно около 8 с» while it is written, then the added paragraph and more ways; no «Ещё» button after |

F002 on the stub: every check in the hand-over has run. Still open: the page-star case (real service, after B003 and F002 are in main).

## Run log 4 (real service)

16 Dec 2026, the card frontend's build 027b8f3 (main 32f63b4 with B003, plus T12), served by the card frontend's own `product-test` 5091 (`atlas_test`, ForceDry, replay) and `product-test-write` 5093 (`atlas_try`, replay; swapped to the cap-0 profile and back for 4e). Headless Chrome over CDP, `?debug`, PC 1600x900 and a phone emulation 393x852 with touch, simple tier. The traveller was put at each star of the run sheet by `POST /api/trail/flights` from the page and a reload. The hidden tab was simulated by overriding `document.hidden` / `visibilityState` and firing `visibilitychange`. Scripts are in the QA scratchpad, not committed. Nothing was found that breaks a criterion. Result: QA passes F002 on this build with no open blocker or major bug.

| Check | Result |
|---|---|
| 1 (5091) | PASS: «Читать» opens the window of a star without a card (article start, «карточки пока нет», «Написать карточку»); double click at the standing star and at a foreign star open their windows, the foreign one without a flight; the star without an article (Приливное замедление) says «в Википедии нет» and still has the button |
| 2, 3a, 3b (5093: A Гравитация and J Время written together) | PASS: «пишется…» under the name for both, ring phase then the tense star, card at about 20 s, new ways («Другие пути ещё 2»), the open window of J replaced the wait in place and showed «создано ИИ и проверено им же». The 8 s notice «написана · Читать» was seen on the stub and on K's return; it was not sampled in these two runs |
| 4a F Электричество | PASS: «создано ИИ · ждёт проверки», about 6 s later «проверено им же», the text changed «в 1900-м» to «в 1752 году», the link to static electricity left the list, «ПРОВЕРКА ИИ ПОПРАВИЛА» listed the two lines, no reload |
| 4b H Звезда | PASS: «создано ИИ», no suffix, polling stopped |
| 4c L Океан and M Земля | PASS: a poll about every 5 s with no cutoff (24 reads by 124 s, still reading after 200 s); M kept «ждёт проверки» and became «проверено им же» by itself at about 4 min; with the tab hidden 60 s: 0 reads; on return 1 read |
| 4d N Приливное замедление | PASS: the hint «путей нет — „Назад“ или „Ещё“ в карточке» and no ways; after «Ещё» the hint is gone |
| 4e Вулкан with cap 0, then 20 | PASS: «создано ИИ · в очереди на проверку», 0 reads in 60 s (no 5 s poll); after the swap back to cap 20 the open window showed «проверено им же» about 8.5 min later (under the 10 min bound) |
| 6a, 6b K Луна | PASS: the reload at 36 s showed «пишется…» again and sent no second `POST`; hidden 210 s: 0 requests while hidden; on return 2 reads of the star (one is the search outcome, the other the second-pass poll resuming; the spec says «сначала один GET», so noted, not filed) and the card was there with the notice «Карточка «Луна» написана · Читать» |
| 7 D Атом | PASS: the service text in the window and in the status line («ИИ ответил не по форме: в нём нет объекта JSON»), «Повторить», the error line left at the press, the retry brought the card |
| 8a, 8c, 8e (5091) | PASS: «пробный прогон — карточка не сохранена», the link to the invented knowledge is a non-pressable dim row (no `POST` on a press), after a reload there is no card; press then reload at once: the button is back, no message, no stuck «пишется…» |
| 9a phone (simple tier, touch) | PASS: a long press opens the window, a tap on the button writes a dry card, the smallest text is 12.8 px, no horizontal overflow at 393 px |
| 9c frame cost | PASS in numbers: full tier, ring and tense star: median 16.7 ms, p99 16.9 ms (901 frames); simple tier on the phone emulation, ring and tense star: median 16.7 ms, p99 17.0 ms. The look of the ring, the tense star and the blast against probe 028 is the author's to judge |
| 11a P Урбанизация | PASS: «ИИ дописывает карточку… N с · обычно около 10 с», the second paragraph is shorter than the first, new links last, no «Ещё» after |
| 11b | PASS: a reload during «ещё» shows the search and the paragraph appears afterwards; one `POST /more` |
| 11c Q Большой Барьерный риф | PASS: the first paragraph stays, «карточка не дописана» with «Повторить» in the window after the reload, «Повторить» sends one `POST /more`. The status-line text «Карточка «…» не дописана» was past its 8 s when sampled |
| I Литература | PASS: the added paragraph is one sentence cut to size |
| Вода (185 s timeout, phone, simple tier) | PASS: «пишется…» the whole time, at about 180 s «Карточка «Вода» не написана: Ответ не успел прийти вовремя», the button is back |
| Page-star case (5091, `?dry`) | PASS: a question whose answer invents a knowledge, a flight to that star (no trail `POST`), the window has no «Написать карточку» and says «знание из пробного ответа — карточку не написать» |
| Leaks, a hundred flights between neighbouring stars (`atlasMemory()`) | PASS in both tiers: full tier 7 geometries and 17 textures at the start, after the flights and at the end; simple tier 7 and 18 at all three points |
| Leaks, ten writes in a row | PASS in both tiers (second try; the first two scripts lost track of where the traveller stood and are not counted): the traveller walked ten stars without a card forward, then wrote a card on each while stepping back with «← Назад». Full tier (start Фундаментальные взаимодействия): 10 cards, `atlasMemory()` 7 geometries and 17 textures at the start and at the end. Simple tier (start Атмосфера Земли): 10 cards, 7 and 18 at both points |
| Not run | 5092 (real AI, the author's word through the product owner), the author's iPhone, 9b (screen off), 9d (context loss), 4e restart on the loader page, S-41..S-48 beyond the criteria except S-48's hidden-tab polling |

## Run log 5 (accepted sky, 5a–c and 8b/8d on copies)

16 Dec 2026. The frozen accepted sky (`data/sky-phone/sky/dist`, 6669def, entry `index-aCasl9ae.js`) served by two copies started by QA from the shell as `product-test-write` (5093, `atlas_try`, replay, can write) and `product-test` (5091, `atlas_test`, ForceDry, replay), with exactly their `launch.json` arguments plus `--Atlas:Sky:Path ../../data/sky-phone/sky/dist` (the default `src/sky/dist` is a stale 13 Dec build with no card window: a first try on it was thrown away). Headless Chrome over CDP, PC 1600x900, `?debug`; the traveller placed by `POST /api/trail/flights` and a reload. The working `product` 5090 and the real AI were not used. Both instances were stopped afterwards.

| Check | Result |
|---|---|
| 5a Гравитация (4418), «Читать», press the link «Масса» | PASS: the window is gone, the traveller stands at Масса (`standingAt` 1047, `cameFrom` 4418) |
| 5b same star, press the star word «Общая теория относительности» in the text | PASS: window gone, standing there (1097, `cameFrom` 4418) |
| 5c Деньги (3419), double click on the foreign star Ликвидность (and, in other runs, Теория денег and Товарные деньги): its window opens with «карточки пока нет» and the button, no flight (`standingAt` stays 3419); «Написать карточку», close the window | PASS: the service log shows the card written for the star (`card-any`); the star stays a small dim one in the sky afterwards (the same look as unwritten neighbours); the traveller never moved. Not sampled: the 8 s notice «Карточка … написана · Читать» (the replay answer arrives in under 100 ms, while the window is still open and shows the text in place) |
| 8b (5091, no `?dry`, read-only instance) Деньги: write | PASS: «пробный прогон — карточка не сохранена»; the server has no card for the star; after a reload the button is back, «карточки пока нет», no stuck «пишется…» |
| 8d (5093, `?dry`) Гравитация with a saved card | PASS: no «Написать карточку» and no «карточка не сохранена» mark; «Ещё» gives a second paragraph followed by «пробный прогон — продолжение не сохранено», the «Ещё» button is gone; the server card is unchanged (`extended` false, 458 characters); after a reload one paragraph and «Ещё» again |

Not run, left to the author's daily use as agreed: 9b, 9d; 6b is TD-32. The real AI (5092) was not needed.

## Run log 6 — T18 refactor (cardWriting split), build 11e6065

Light regression, QA deploy 11e6065 (qa-write 5190, replay AI, atlas_qa, headless Chrome). All PASS, same message lines and controls as 1.1:

| Check | Result |
|---|---|
| Write a card on a foreign star (window closed while writing) | PASS: wait line «ИИ пишет карточку… N с обычно около 8 с», no flight, notice «Карточка «…» написана» |
| Failure (Музыка, `card-broken`) | PASS: «ИИ ответил не по форме: в нём нет объекта JSON.» and «Повторить»; Повторить re-sends |
| «Ещё» on a card | PASS: «ИИ дописывает карточку… N с», then the card is extended (`extended` true), button gone |
| Reload during writing (Ветер, 20 s) | PASS: the wait line resumes after reload with the server's elapsed time, then the card appears, «Ещё» shown |

Not covered: buzz on a phone, the search-after-lost-answer path in isolation (only the resume-by-`cardWriting` path was seen), the notice after a reload.

## Run log 7 — F002 1.2 T21–T28 on the dev stub, build 9408de2

Own QA deploy of 9408de2 (frozen checkout `data/qa/checkout`), `vite --mode stub` on 5193, headless Chrome (ANGLE/D3D11 on the real GPU) with CDP; full tier and `?tier=simple`, PC 1600×900 and phone 390×844 (touch emulation). The stub is in memory, so each star scenario was run after a restart.

| Case | Result |
|---|---|
| UC-1 / 14a: «Связи» on «Эхо дальней звезды» (20 s) | PASS: window closes, «ищутся связи…» under the name for 20.2 s, the star tense, no ring or burst; the paths grow and the show starts; «✓» on «Оптика» (confirmed), none on the AI-made ones |
| Plates (T26), full and simple | PASS on hover: «зависит от · создано ИИ · из Википедии или ваше», «состоит из · создано ИИ», «история · создано ИИ» |
| Star with only new targets («Пустой берег», phone, both tiers) | PASS: no «✓» anywhere |
| 14c / error: «Тихий шторм» (502, then ok) | PASS: the window opens by itself with «ИИ ответил не по форме; попробуйте ещё раз» and «Повторить»; «Повторить» closes it, «ищутся связи…», paths arrive |
| Links arrive during a flight (12a analogue) | PASS: message «Связи «…» найдены · Показать»; «Показать» starts the show; no «Другие пути» during the show; «← Назад» ends it with no flight and no back-step; the message goes after 8 s |
| Card ready while free (12) | PASS: window opens by itself at 20.3 s, no message |
| Card ready while another star's window is open (12b) | PASS: message «Карточка «…» написана · Читать»; «Читать» opens the card window, no flight |
| 14f two tabs, card first, then «Связи» in the other | PASS: the second shows «ищутся связи…», then the card's ways; the server has a card and no proposed links |
| 14f two tabs, «Связи» first, then «Написать карточку» in the other | PASS: waits ~21 s, then the card is written, ways are the card's |
| 13g phone (simple, then full): one touch on a neighbour names it, double touch flies | PASS (trail unchanged after one touch, standing at the neighbour after two) |

Observations, not filed:
- In the full tier on a PC, «Нить знаний» (a lit neighbour at the bottom, above the button strip) stays unnamed during the show, while the other lit neighbours are named; its plate shows on hover. «Свет» is off screen from that camera. Asked to confirm that the strip hides labels by design.
- A hidden tab (the first tab after a second one opens) does not resolve until it is shown again — as the spec says (polling stops while hidden).
- The debug panel (`?debug`) covers a star at the top of a 390 px screen, so a touch there hits the panel; dev only.

Not run: 14 on the real backend (T29–T31), 13a–e, 13f, 13h, 12c, 12e–h, 14b, 14d, 14e, 14g, the real-tier screenshots of lit neighbours on a phone beyond the two shots, `?meter`, 9b/9d (author).

## Run log 8 — F002 1.2 T29–T31 on c198a9a (stub, then the real service)

Frozen deploy of c198a9a (`Deploy-Qa -ResetDatabase`): stub on 5193 for T29; the real service for T31 on my own copy `atlas_qa` (qa-write 5190, qa-replay 5191 = cannot write, replay AI, the seed of the replay README: R 2132584, R2 2132579, R3 2132580, R4 2132577, R5 2132578, S 2132583). Not `atlas_try`/5093: same code, but frozen and not shared. Headless Chrome, full tier, PC; phone width for the message line. A newer commit 5720f37 (GPT fixes on c198a9a) exists and is not covered.

| Case | Result |
|---|---|
| 14a R, «Связи» (real) | PASS: window closes, «ищутся связи…» 22 s, show with «✓ Домашняя обсерватория автора»; server: four ways (Свет ✓, Домашняя обсерватория ✓, two without ✓) |
| 14b R2 reload during the wait (real) | PASS: «ищутся связи…» again after reload (`linksWriting` true), paths after ~22 s |
| 14c S (real) | PASS: window opens by itself with «ИИ ответил не по форме: в нём нет объекта JSON.» + «Повторить», nothing stored; retry gives the show |
| 14d R, «Написать карточку» after 14a | PASS: ways become the card's four links |
| 14e qa-replay (cannot write), R5 | PASS: «ищутся связи…» 22 s, the dry show («✓ Домашняя обсерватория»), server has no ways; after a reload «Связи» is back. The second-tab part not sampled cleanly (the first tab is hidden while a second one is in front, so it neither shows nor resolves until visible) |
| 14f two tabs, card first (R3), links first (R4) (real) | PASS: the waiting tab shows «ищутся связи…»/«пишется…», then the other operation; R3 has no `links` generation, R4 one `links` and one `card` |
| 12e J2 write, reload while `cardWriting` true | PASS: «пишется…» resumes, the window opens by itself at ~22 s with the card |
| 12f/8e qa-replay, press and reload at once | PASS: «пишется…» gone by ~11 s, no window, no message |
| Stub: 14b reload, dry (message «Пробный прогон: …», no show), message over an open card | PASS: «Показать» closes the card and starts the show |
| c198a9a 1: message above the card backdrop | PASS (clicking «Показать» with a card open works) |
| c198a9a 1: at 390 px the line does not cover the card's own buttons | PASS, but BUG-025 (minor): the line is a five-line wrapped pill covering the bottom controls |
| c198a9a 1: keyboard reaches the line while a card is open | NO: Tab cycles inside the card only (answered, noted in BUG-025) |
| c198a9a 2–3: paged-away star's card / «Показать» with no ways | not run (needs paging scenarios) |

Not run: 13a–d, 13f, 13h, 12c, 12g, 12h as a whole, 14g (unit), leaks, spec-reviewer, `?meter`; 9a/9b stay with the author.

## Run log 9 — F002 1.2 fixes up to 5f014d4 (stub)

Frozen deploy of 5f014d4, dev stub on 5193 (stopped). The service did not change after c198a9a (run log 8), so T31 was not repeated.

| Case | Result |
|---|---|
| 5720f37/5f014d4: window of a way star without card or ways, «Связи», page away so it leaves the sky, answer arrives | PASS: message «Связи «Нить знаний» найдены · Показать»; «Показать» opens its window, no «Связи» button, three ways each with «создано ИИ» and «✓» where confirmed |
| Links arrive while flown away from the star | unchanged: the star stays on the route, «Показать» starts the show, «← Назад» ends it with no back-step |
| c198a9a/BUG-025 at 390 px | still open: the line is the same five-line pill covering the bottom controls; Tab cycles only inside an open card |

Not run: camera distance while zooming toward the shown star (BUG-003; no camera hook in the build), «Показать» with the question field or the answer window open.

## Run log 10 — F002 1.2 at 249d72a (real service on atlas_qa 5190, stub 5193; all stopped)

| Case | Result |
|---|---|
| BUG-025 extras: card has no `aria-modal`; the sky behind stays inert/aria-hidden | PASS |
| Tab to the message's text button with a card open, Enter | PASS: message goes, focus lands on the card title (H2), card stays open, Escape then closes it |
| 13a (star 9, own star, «Связи») | PASS: window closes, all nine ways at once with names; Escape returns to the usual set |
| 13b/c (other star's window, «Связи», Escape) | PASS (neighbour press→flight not repeated here; stub run 7 covered it); standing star unchanged |
| 13d first part (N 2132571, `verify-drop-all`) | PASS: card written, ways 0, window has no «Связи». Second part (camera from far away) not run |
| 13f full tier, J2 with 9 ways, no card | PASS: all nine at once. Simple tier: at most six named |
| 12g answer reveal (`?debug`, 20 s) with a card finishing in it | PASS: message at 21 s, «Читать» does nothing until the reveal ends (~35 s), then opens the window |
| «Показать» with the question field open (stub) | PASS: field closes, show starts |
| 12h two tabs | PARTIAL: second tab shows the message, first tab (hidden) resolves only when shown (as specified); the first-tab-window-on-return part not cleanly captured |

Not run: 12c (two cards at once), 12h in full, «Показать» with an answer window open, camera distance in a show (BUG-003; no hook), leaks, spec-reviewer, 9a/9b (author).

## Run log 11 — keyboard/inert fixes on 22ba05b (stub, simple tier; stopped)

| Case | Result |
|---|---|
| Tab to the message's text button with a card open, Enter | PASS: focus on the card title, card open, Escape closes it |
| Sky controls inert with a card open | PASS: inert roots present, no `aria-modal` |
| Lost WebGL context (forced via `WEBGL_lose_context`) with a card open | PASS: «Перезагрузить» present with an inert ancestor, Tab cycles only inside the card; after Escape the ancestor is not inert and the button takes focus |

Not run: reading the accessibility tree through a screen reader; pressing «Перезагрузить» (would reload).

## Run log 12 — leaks on 22ba05b (stub; headless Chrome; `Memory.getDOMCounters` after a forced GC, `atlasMemory()`, localStorage)

| Case | Result |
|---|---|
| 12 card open/close cycles during a links wait | PASS: DOM nodes 166 → 168, listeners 42 → 42 (full tier); simple tier 191 → 193, 43 → 43 |
| 12 shows on a star with ways (6 with Escape, 6 with «← Назад»), reload | PASS: nodes 178 / listeners 43 flat after shows 2, 6, 12 and after reload; geometries 8 and textures 17 unchanged (simple 7 and 20 unchanged) |
| localStorage notes | PASS: one `atlas.card-writing.v2.<id>.<op>` key while the wait runs (visible in both tabs), none after the wait ends, in either tab, nor after a reload |
| Note: without a GC and a 3 s settle the counts swing (nodes up to 340) while windows animate away; they return to the baseline |

T31 leak item complete.

## Run log 13 — T31 browser checks at aa430e5 (real service, own copy `atlas_qa`)

Setup, for the record (answers FRONT's question about log 8): all real-service runs (log 8 on c198a9a, this log on aa430e5) are on my own frozen deploy and its copy `atlas_qa` (qa-write 5190 / qa-replay 5191, replay AI), **not** `atlas_try`/5093. `Deploy-Qa.ps1 -ResetDatabase` builds the copy and runs `Seed-Replay.ps1` itself, the same seed as the README (R, R2–R5, S, J2, T2, T3 got the same numbers as the `atlas_try` column), so the recorded answers and star numbers are identical; the code is the frozen worktree of the commit. Headless Chrome, full tier.

| Case | Result |
|---|---|
| 12c (A R3 slow 20 s, B R4 instant, author free) | PASS: B's window opens by itself, the second card (A) gives the message «Карточка «Закон убывающего эха» написана · Читать» |
| 12d card error (Музыка 261, `card-broken`) | PASS: the window opens by itself with «Повторить»; nothing stored (no card) |
| 12a card during a flight (Луна 60 s, J2 20 s; flight started by a touch double tap on a neighbour a few seconds before the card) | INCONCLUSIVE: the flight happened (trail moved to the neighbour) but it is only a few seconds long, so the card arrived after the arrival and its window opened by itself; the message-line path is covered by 12b and by the stub's links analogue. A card timed inside a flight needs a longer flight |
| 3a on the real service (12c and 12d runs) | PASS: window opens by itself, no message in the line for the first card |
| 2 on the real service | PASS: «Написать карточку» closes the window, «пишется…» appears (all runs) |
| 3d on the real service | NOT RUN: no slow card star left on this copy (4418, 4201, 5905, 602134 were used by the earlier cases); stub run 7 covered it |
| 13e (R after 14a, reload, reopen, «Связи») | PASS: the show gives the same ways with «✓ Домашняя обсерватория автора», and `generation` for R stays `links=1` (no AI call) |
| 13h | PARTIAL: with the answer already in, a window opened afterwards and «Связи» closes it and shows the ways. The ordering «answer arrives while the window is open» did not complete (the replay question did not resolve in two attempts), not judged |
| 13d second half (camera from the whole sky) | NOT RUN (no camera hook) |
| 12h return to the first tab | NOT RUN beyond the first-tab-hidden behaviour (resolves when shown) |
| 14e second-tab part (qa-replay) | PASS (run `h2`): both tabs show «ищутся связи…» and it goes out silently at ~7 s, no message, no ways stored; after a reload «Связи» is back |
| T13 regression: 7 (Атом 310, `card-retry`) | PASS: error window with «Повторить», retry gives the card |
| T13: 4a (Электричество 1093, `card-checked` + `verify-fixes`) | PASS: card, then the check changes the text and a link is withdrawn («Связь со статическим электричеством снята…») |
| T13: 8a (`?dry`, Математика 645) | PASS: probe card in the window, nothing stored, after reload «Написать карточку» is back |
| T13: 11a (Урбанизация 73, `card-more-slow`) | PASS with a note: «Ещё» closes the window, «пишется…» runs, then `extended` true; it took about 40 s on this copy (the 20 s recorded delay plus the verification queue) |
| T13: 5a/5b, 6, 8b/d/e, 4c–e, 9 | not run this time (6a/8e/12e/f ran in log 8; the light regression passed in log 6) |

Leak check at 22ba05b is in log 12 (nothing changed in the sky since).
