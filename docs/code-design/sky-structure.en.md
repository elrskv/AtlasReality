# The sky's code structure — TD-54

- **Status:** done — the moves finished on 20 December (e8c116b … 1bccaa4), TD-54 closed, the leftovers are TD-55. Before: reviewed by the architect (Fable, 16 December 2026: accepted with seven changes, all applied below); the rule is in the frontend standard 0.5, sections 2 and 4. This document keeps the reasoning and the move list. The assistant's choice (§176); the author may cancel it
- **Date:** 16 December 2026
- **Russian version:** [`sky-structure.ru.md`](sky-structure.ru.md)

## The problem

`src/sky/src` holds 171 code files and 134 test files in four flat folders: `game` 87 code files and 97 tests, `engine` 50 and 22, `ui` 24 (with CSS) and 6, `api` 10 and 9. Six files that assemble the parts (`make*.ts`, `startEngine.ts`, `gatedJourney.ts`) sit next to `main.ts`. A folder of a hundred and eighty files shows no features: the card, the answer's fog and the labels are told apart only by name prefixes, and a prefix is not a boundary — nothing stops `stars.ts` from importing the journey.

Inside a layer the files already form a few features. Measured on `main` (sky code as in 6669def), with the plan below production code needs no import that goes "upwards" between feature folders: the grouping follows the code.

## The rule

1. **The layer stays the first level and the hard boundary.** `game`, `engine`, `ui`, `api` keep their names, and the table of what a layer may import is unchanged. `game` still knows nothing of three.js and the DOM; `tsconfig.game.json` still checks it alone.
2. **Inside a layer — folders by feature.** A feature folder is named with a word of the product (the glossary), the same word in every layer where the feature has code: `card` in `game`, `engine` and `ui` is the card; `reveal` in `game` and `engine` is the constellation coming out of the answer's fog. One level only: no folders inside a feature folder.
3. **Order inside a layer.** Each layer has an ordered list of its folders, lowest first. A file may import from its own folder and from folders before it in the list, never from a later one. So there are no cycles between features, and the list reads as a map of the layer.
4. **`core` of a layer** is the lowest folder of `game` and `engine` (in `ui` — after `locales`): types, ports, small primitives used across the layer.
5. **No barrels.** A feature folder has no `index.ts`; imports name the file. A barrel hides which file depends on which, makes cycles easy, and would stop the lint pattern from telling a sibling folder from a file.
6. **Tests stay by their module.** A test sits in the folder of the module whose name is the longest prefix of its own (`journeyBack.test.ts` by `journey.ts`); the scenario tests that match no module are placed by hand in the move list. Tests and test helpers may import any folder of their layer: they are where features meet on purpose. Production code never imports a test or a test helper. A helper is `testing.ts`, `*Testing.ts` or `*Fakes.ts`.
7. **A small layer may stay flat.** A layer of more than 25 code files (`.ts` and `.tsx`, tests left out) must be split — the layout test reports it; a smaller one may stay flat: `api` (10 code files) has no folders. `ui` is split at 24 code files and six stylesheets: its windows have features and styles of their own.
8. **The assembly is `wiring/`.** `main.ts` stays at the root (the page's entry). The six files that assemble one piece each are in `src/wiring/`; only `main.ts` imports them — they import neither `main.ts` nor each other — and no layer imports `main.ts` or `wiring/`. Every relative import is in its shortest form, so the order cannot be walked around with `./` or `../` inside a path.
9. **A move keeps the file name.** Folders say the feature; names stay, so a search, `git log --follow` and the documents keep finding them. Renames are a later pass (TD-55).

**How it is checked — the linter and one test, no new package:**

- `src/sky/structure.ts` exports `ORDER` (the folder list per layer) and `HELPERS`. `eslint.config.js` imports it and generates one block per feature folder, placed after the four layer blocks. Each block **restates the layer's own patterns** (a later `no-restricted-imports` replaces an earlier one, it does not merge) and adds a `regex` pattern for the folders after it — `^(\./)?(\.\./)+(<layer>/)?(<later folders>)(/|$)` (a glob like `**/card/**` would also block the legal `../../game/card/x` from `engine`), plus the pattern for test helpers. Tests and helpers are left to the plain layer block.
- Every layer's patterns also forbid `main` and `wiring/` (closes the second half of TD-25).
- `dev/structure.test.ts` (vitest already includes `dev/`) checks what the linter cannot see: every file of `game`, `engine` and `ui` is in a folder of `ORDER`, every folder of `ORDER` exists, `api` is flat and under 26 code files. A `Linter.verify` test on fake paths proves the order rule itself: an upward import is reported, a downward one and `../../game/card/x` from `engine` are not, a layer boundary still holds inside a folder block.
- Two local lint rules in `structure.ts` (no new package): `structure/shortest-import` compares every relative import with the shortest path from its file — a detour like `../wiring/x` from `wiring/` or `../../../src/game/sky/x` fails, so the patterns above see every import; a `?query` or `#hash` on a relative import is forbidden; `import()`, `vi.importActual` and `vi.importMock` take only a file of their own folder, written out (`import('./x')`). `structure/static-import` forbids in production code `import()` and everything of `import.meta` but `env` (`glob`, `new URL(…, import.meta.url)`). `tsc` catches a wrong letter case in a path and a path from the root (`/src/…`) (TS1261, TS2307), but not a path from the root with a Vite query (`?worker`). The rules catch a mistake, not a deliberate way round them; the known ways round are TD-57. The assembly's tests do not import `main.ts` either; `wiring/` is flat, hidden folders included (the layout test). The `Linter.verify` test checks the rules on made-up paths; the folder checks run on the disk.

## The folders

Lowest first; code files without tests, test helpers included.

**`game`:**

| # | Folder | What | Files |
|---|---|---|---|
| 1 | `core` | model, ports, result, vector, tiers, colours of link families, start, flight events | `model` `ports` `result` `vec` `quality` `palette` `boot` `flightEvents` `testing` |
| 2 | `sky` | what is known of the sky: stars, links, ways, the chosen route — star batches of the future walking mode land here | `stars` `linkSet` `linkGlow` `skyLinks` `routeChoice` `routeSteps` `routeStepsTesting` `ways` `waysTurn` |
| 3 | `camera` | the camera and where things stand in space | `camera` `spring` `selfTurn` `views` `framing` `placing` `layout` `spark` |
| 4 | `labels` | names on the sky and where they stand | `labels` `labelBox` `labelHit` `labelLayout` `labelLayoutTesting` `labelStand` `starLabels` `skyLabels` |
| 5 | `reveal` | the answer's fog and the constellation coming out of it; `lastAnswer` (the «Ответ» button after a reload) belongs to the answer but sits here because `answerReveal` reads it | `answerFog` `answerReveal` `answerRevealFakes` `fogReading` `revealEngine` `revealGate` `revealTesting` `revealTimeline` `veil` `lastAnswer` |
| 6 | `input` | pointer, touch and keys reduced to gestures; aiming at ways | `input` `inputGate` `doubleTap` `keyTarget` `wayAim` `wayProjector` |
| 7 | `journey` | the flight, the trail, «Назад», page stars, gestures turned into moves | `journey` `journeyStage` `journeyTesting` `backMove` `moves` `flightMemory` `trailCheck` `trailCheckTesting` `trailMarks` `standing` `hint` `notice` `pageStars` `pageTrailTesting` `waysView` `controls` `fingers` `unknownService` |
| 8 | `answer` | asking a question and directing the answer's reveal | `asking` `askingTesting` `submission` `pending` `unsavedRoutes` `revealDirector` |
| 9 | `card` | the card: writing, watching, search, text, notices | `cardSearch` `cardSearchWait` `cardSky` `cardText` `cardViews` `cardWatch` `cardWriting` `cardWritingTesting` `knowledgeBook` `loaderPose` `notices` |
| 10 | `meter` | frame statistics; last, because nothing should import diagnostics | `frameStats` `steadyRun` |

Tests placed by hand: `starsLift`, `routeFlights` → `sky`; `constellationFrame`, `sparkTiming` → `camera`; `pinch` → `input`.

**`engine`:**

| # | Folder | What | Files |
|---|---|---|---|
| 1 | `core` | the look's numbers, emergence, shared node functions | `look` `random` `noise` `starColour` `emergence` `emergenceNodes` `reveal` `strain` `gasNodes` |
| 2 | `platform` | GPU and WebGL start, the canvas, browser input | `gpu` `webgl` `launch` `glWait` `device` `canvasSize` `canvasInput` `pageInput` |
| 3 | `stars` | knowledge stars, the hero star, the traveller, picking | `heroStar` `knowledgeStars` `starDisc` `starHalo` `starSphere` `plasma` `pick` `traveller` `debugStars` |
| 4 | `links` | link ribbons and ways | `ribbonBuffers` `ribbonNodes` `ribbons` `wayNodes` `debugLinks` |
| 5 | `reveal` | the answer's fog drawn | `answerFogMesh` `fogNodes` `skyReveal` `revealAdapter` |
| 6 | `nebula` | the nebula and the backdrop | `nebula` `nebulaLight` `nebulaVolume` `backdrop` |
| 7 | `card` | the card's side of the device (buzz, page in front) and the writing rings | `cardDevice` `writingRing` `writings` |
| 8 | `meter` | the frame meter, memory | `meter` `debugMemory` |
| 9 | `scene` | the scene and the frame that put it all together | `engine` `frame` `skyScene` `screenPoint` `backLayer` `debugFog` |

`engine/core/reveal.ts` (star emergence) beside the folder `engine/reveal/` is a known clash, left for the rename pass (TD-55). Test placed by hand: `webglRenderer` → `platform`.

**`ui`:**

| # | Folder | What | Files |
|---|---|---|---|
| 1 | `locales` | where it was: the Cyrillic lint rule, `vite.config.ts` and `page.test.ts` (it reads `../../../index.html`) name it | `locale` (moves in) `ru` `page` |
| 2 | `core` | the layer under every window, the modal, the common style | `Layer` `useModal` `style.css` `uiTesting` |
| 3 | `card` | the card window; `SkyWindows` is the model of all windows but imports `CardWindow`, so it sits here (TD-55: split the type from the card) | `CardWindow` `CardLinks` `CardText` `CardWriting` `cardView` `card.css` `SkyWindows` |
| 4 | `sky` | over the sky: labels, the reticle, ways buttons | `SkyLabels` `labelPlacer` `Reticle` `hover.css` `WaysButtons` `ways.css` |
| 5 | `answer` | the question window and its failures | `QuestionWindow` `QuestionFailure` `AnswerButton` `question.css` |
| 6 | `meter` | the meter panel | `Meter` |
| 7 | `shell` | what mounts the rest: the top bar, the boot screen, the notice line | `mount` `TopBar` `topbar.css` `BootScreen` `NoticeLine` |

Test placed by hand: `windows14` → `shell`.

**Root:** `main.ts`; `wiring/` — `makeAnswer` `makeCard` `makeMeter` `makeRoute` `startEngine` `gatedJourney`. **`api`** stays flat.

## How the moves go

- **Behaviour does not change; only paths do.** Nothing is edited except import specifiers and the config lines that name moved files. Specifiers are edited in place: an import line is never reordered, merged or split (the bundle depends on import order).
- **Every importer, not only `src/sky/src`:** `src/sky/dev/loader/loader.ts` (11 imports into `game` and `engine`; type-checked), `prototype/card-writing/writing.ts` (three imports of `engine`; nothing checks it — rewritten in the engine commit), `vite.config.ts`, `eslint.config.js`. The importer list comes from the read-only planner, not from a search by hand.
- **Config paths move with their file, in the same commit:** the coverage `exclude` in `vite.config.ts` and the Cyrillic `ignores` in `eslint.config.js` keep naming `testing.ts` and `journeyTesting.ts` by exact path (a glob would change the coverage base).
- **Proof, each commit:**
  - `npm run check` green;
  - the vitest file and test counts and the line coverage of `game` the same as before;
  - the production build compared with the one before: the `.js` and `.css` assets must be byte for byte the same (today `index-aCasl9ae.js` — the build the author accepted); source maps differ and are not compared. If they differ: both sides with `--minify false`, a diff without module-path comments, investigated before the commit;
  - `git ls-files` shows the moved names in exact case (Windows does not tell `card/` from `Card`);
  - a search for side-effect CSS imports and dynamic `import()` in tests finds no stale path.
- **Order of commits** (each one green and pushed on its own; one commit holds all moves of its folders and all their importers):
  1. `structure.ts`, the generated folder blocks, TD-25's `main`/`wiring` patterns, `dev/structure.test.ts` and the `Linter.verify` test — the layout test lists the folders as they will be, and marks the layers not yet moved as pending.
  2. `wiring/`.
  3. `ui`.
  4. `engine` (with `prototype/card-writing/writing.ts`).
  5. `game` in three commits: `core`, `sky`, `camera`; `labels`, `reveal`, `input`; `journey`, `answer`, `card`, `meter`.
  6. The standard's paths that name files (`engine/core/look.ts`, `game/core/palette.ts`, `game/camera/views.ts`, `ui/core/style.css`) — once they exist.
- **How a file is moved:** `git mv` (the content does not change and git keeps the history); then the import specifiers of the moved file and of every importer are rewritten with the Edit tool, one specifier at a time, from the planner's list. No script writes under `src/`. Agents may share a commit's rewrites by file, never two agents on one file.
- **Approved specs and plans are not edited:** they name the paths of their time.
- **Branches:** the only unmerged branch that touches the sky, `claude/card-frontend-t12-prep`, has five files in `api` and `dev` only; re-checked with `git branch --no-merged main` before each commit.
- **The frozen sky** (`data/sky-phone`, `data/release`) is built output and does not depend on `src` paths; the working product on 5090 is not touched.

## What this does not do

- It does not shorten long files (`journey.ts`, `main.ts`, `heroStar.ts` — TD-32, TD-35): a move and a split in one commit would hide behaviour changes.
- It does not rename files (rule 9; TD-55).

## Debt it leaves — TD-55

- Renames deferred by rule 9: `engine/core/reveal.ts` (beside `engine/reveal/`), `unknownService.ts` → `unknownServiceFakes.ts`, `notice` and `notices` one letter apart.
- `ui/card/SkyWindows.tsx`: split the windows' model from the card wiring.
- Dynamic `import()` outside the import rule.

**Done in TD-55 (20 December):** `engine/core/reveal.ts` → `engine/core/ignition.ts` (a star catching fire), `game/journey/notice.ts` → `flightNotice.ts`, `unknownService.ts` → `unknownServiceFakes.ts` (the helper list in `structure.ts` is now by name pattern only); the `SkyJourney` type is in `ui/core/skyJourney.ts`, so the card no longer imports the windows' model; after GPT's findings the local lint rule `structure/static-import` forbids `import()` in production code however it is written, and `structure/shortest-import` forbids a relative import longer than the shortest path.
