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
