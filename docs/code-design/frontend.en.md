# Code design of the sky

- **Version:** 0.4 (11 December: two tiers — WebGPU on the PC, the simple tier on WebGL 2 on a page without a secure context (the phone over http) and with `?tier=simple`, a WebGPU failure on the PC gives a message with a link (§3), article 26, §124, ADR 0006, addendum 2; 10 December: WebGPU only — article 26, §111; localisation — article 15, §114; writing scenarios are checked on a copy of the database)
- **Status:** accepted by the assistant under article 18 of the constitution after a blind GPT check (version 0.4 — three passes on 11 December, findings applied); in force until the author cancels it. The author has not read the standard. The author's decisions are marked **[D]**; the rest is the assistant's choice, which the author may cancel
- **Date:** 9 December 2026
- **Russian version:** [`frontend.ru.md`](frontend.ru.md)

How the client is written. The stack and the reasons are in [ADR 0006](../adr/0006-frontend-stack.en.md). How the game works and looks is in [`../concept/design-01-game-design.en.md`](../concept/design-01-game-design.en.md); this document is only about code.

## 1. Foundation

- **The atlas is a three-dimensional game, not a web page [D, §44].** The code is built like a game: a frame loop, a camera, input, state. Page-design skills and techniques are not applied to the sky.
- **The design of version 1 is accepted by the author [D, §47]:** the "Cosmos" style, the card as a modal window, going back, links are shown gradually, link names on hover, a cursor of its own. The graphics "definitely have room to grow"; their quality is not enough for the product **[D, §64]**.
- **The phone is a full-fledged platform [D]:** the application is opened from a phone over the home network.
- The stack: TypeScript, three.js (the full tier on WebGPU; the simple tier on WebGL 2 on a page over http on the home address (the phone) and with `?tier=simple`, the choice and failures — §3; article 26, §111, §124; ADR 0006, addenda 1 and 2), Vite, Preact with signals — the assistant's choice on the author's instruction (§64).

## 2. Layout

```
src/sky/
  index.html
  src/
    main.ts              wiring: creates the parts and starts the loop
    engine/              rendering: scene, materials and shaders, frame processing, quality tiers
    game/                state and rules: sky, star, trail, camera, input
    ui/                  windows on top of the canvas: question, answer, card, trail
    api/                 typed client of the service
  vite.config.ts         the build puts the files into dist/; the service serves them from there (`Atlas:Sky:Path`, B002)
```

- `game` knows nothing about three.js: the camera and the state are numbers and structures. `engine` reads the state and draws.
- `ui` knows nothing about `engine`. A window reads the state through signals and calls `game` actions.
- `api` is the only place that has the service's endpoints and the response shapes.

## 3. Rules

**Frame**

- The target is 60 frames per second on PC and no fewer than 30 on the phone. Measurement is part of the check, not an impression. Acceptance is by the 15-second measurement (median and 99th percentile) with the thresholds, scenes and conditions of F001, clarification 16; on the phone at once and after 15 minutes. The frame cost is for finding where the time goes, not for acceptance.
- Nothing is created in the frame loop: objects, vectors and arrays are allocated in advance and reused.
- Many identical objects are drawn with one call (instancing), background stars — as particles.
- Shaders are compiled in advance, on the loading screen, so that the first showing of an effect causes no pause.
- Two tiers **[D, §124]**: full on WebGPU (the PC), simple on WebGL 2 for the phone on the web. The client picks the tier once at start, by how the page was opened (ADR 0006, addendum 2, item 1): a page without a secure context (http on the home address) — simple; `?tier=simple` — simple (it only lowers); otherwise full, and on any WebGPU failure a message with the link "open in the simple mode", with no automatic fallback. After start the renderer's real backend is checked: full — `WebGPUBackend`, simple — `WebGLBackend`; anything else is a start error. three.js never switches the tier by itself. Full: our own adapter and device, a renderer with no fallback path, no `webgl2` request; simple: `WebGPURenderer({ forceWebGL: true })`, no `webgpu` request. Every branch of the choice and of the failures has a test with stubs (ADR 0006, addendum 2, "What to verify", 1–7), test 7 among them — the choice of the simple tier's frame chain: without `RGBA16F` (a stubbed `getExtension`) the fallback chain (`RGBA8`, no `BloomNode`) is chosen and drawing a frame is called; the tests are part of `npm run check`. That real WebGL 2 draws a first frame with the fallback chain is checked in the browser on the dev server with `?tier=simple&chain=rgba8`. Every new technique of the picture says what it does in the simple tier: the same, simpler, or nothing.
- Common client code uses no browser feature that needs a secure context (`crypto.randomUUID`, `crypto.subtle`, `navigator.clipboard` and the others in ADR 0006, addendum 2, point 4): the phone opens the sky over http. `crypto.randomUUID` is banned by a lint rule — it comes with the submission id in F001 1.2 (until then — TD-25).

**Data**

- The client is thin: there is no data in it, everything comes from `/api`. Knowledge is loaded as the flight goes (a conclusion of probe 017).
- **Stars are drawn in batches [D, §77]:** a mode of walking the whole knowledge graph will come in the future. The scene never assumes all stars are known in advance: a batch is added to the instances and leaves when it is no longer needed. Where a batch comes from is the contract's business: today the sky snapshot comes whole (`GET /api/sky`) and a star's neighbours by a separate request (F001); loading the graph over the network in portions comes with the walking-mode spec and a change to the B001 contract.
- The shapes of the service's responses are described by types in `api/`. The source is the service's OpenAPI description (`npm run api` makes `api/types.gen.ts`, nobody edits it by hand). When the contract changes, the types are made again and committed with the code that uses them; that `npm run check` does not yet catch stale types is TD-26.
- A writing call supports the dry run (`?dry`).

**Text and windows**

- Text is drawn by the browser, on top of the canvas. The content of the atlas is Russian **[D, §32]**. The interface supports localisation from the start **[D, §114]**: labels, hints and error messages live in locale files (`ui/locales/<language>.ts`, the same keys), the code holds only keys; the first language is Russian. Cyrillic in code outside the locale files is a lint error. The sky tells the service's errors apart by code (`type`) — the code decides what to do; it shows the non-empty `detail` of a final answer as it is (the service takes it from its own resources, with particulars such as the question length limit); the text from its own locale only when there is no usable service text (no connection, an answer not from the service). Intermediate answers (the search for an answer after a drop) are not shown to the author (F001 1.2, clarifications 18 and 24).
- A window does not stop the frame loop and does not block the sky longer than it is open.

**Input**

- Mouse, touch and keyboard are reduced to the same game actions (`flyTo`, `pan`, `openCard`); the rules of the game do not know what the press was made with.
- Moving with the mouse is the right button with motion **[D, §61]**. The other gestures are game-design hypotheses.

**Other**

- All libraries and fonts are in the build; there are no external addresses.
- Strict TypeScript; `any` is forbidden.
- A shader that is not obvious begins with a comment: what it draws and where the technique comes from.

## 4. Code quality

**The front is written from scratch, with an emphasis on code quality; the prototype is referenced for its graphics, not its code [D, §82].** Probe code is not copied and is not a model of structure: from the probes only the look of the sky is taken (screenshots); behaviour is set by the spec. Below is how the emphasis on quality is checked; the rules are the assistant's proposal.

**Layer boundaries** are checked by the linter, not by agreement:

| Layer | May import |
|---|---|
| `game` | nothing from the client; only its own modules |
| `engine`, `ui` | `game` |
| `api` | `game` — types and the `AtlasApi` port it implements (the linter so far forbids `api` only `engine` and `ui`; it does not catch value imports from `game` — TD-25) |
| `main.ts` | everything: assembles the parts and passes dependencies; nobody imports `main.ts` itself (the linter does not forbid it yet — TD-25) |
| `make*.ts`, `startEngine.ts`, `gatedJourney.ts` (next to `main.ts`) | everything, as `main.ts`: they are its parts, split out for size — each assembles one piece (the answer, the card, the route, the meter, the engine); only `main.ts` imports them |

- `game` declares what it needs from the service as an interface (`AtlasApi`); `api` implements it; `main.ts` wires them. No global objects and no singletons except the assembly in `main.ts`.
- One module, one responsibility. A module longer than 300 lines or a function longer than 50 is a reason to split; an exception is explained by a comment.

**Tools.** One command, `npm run check`: type check, linter, tests, build. A task is closed when it passes with no errors and no warnings.

- TypeScript in strict mode, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. `any`, unchecked `as` and `!` are forbidden by the linter.
- ESLint with `typescript-eslint` in strict type-checked mode; layer boundaries by an import rule. Formatting is Prettier: no arguments about style.
- `vitest` tests for the logic of `game`; line coverage of `game` at least 80%. Code that draws is not covered by tests: it is checked by eye and by measurement.

**Resources and errors.**

- Whoever creates a GPU object (geometry, material, texture, render target) has `dispose()`; a leak is looked for like this: a repeatable route of a hundred flights that comes back to the starting star, after warm-up and once the star batches are loaded; `renderer.info.memory` at the end is the same as at the start: the counts of geometries and textures and the memory of textures and buffers; measured at one point of the route, after loading and releasing are finished; in each tier.
- An error is never swallowed silently: an `api` call returns a result or an error with a human-readable text, and the game decides what to show.
- Numbers live in named constants with units, not inside function bodies. Numbers of the look that one will want to tune by eye (colours, sizes, speeds, thresholds, tiers) live in the lowest layer that all their readers may import: what only drawing reads is in `engine/look.ts`; what both drawing and the windows need is in `game` (link family colours in `game/palette.ts`, the field of view in `game/views.ts`), re-exported by `engine/look.ts`; the windows' colours are CSS variables in `ui/style.css`; numbers of how an algorithm works (noise offsets, hash weights, layer counts) are constants at the top of their module.
- Names are English, from the glossary.

**Review.** After each step of the plan, the code review agent; what it finds is fixed before the next step. After implementation, the `spec-reviewer` agent.

## 5. Checking

- The assistant checks the sky itself, in the built-in browser, and only on instances that do not write to the author's layer: reading scenarios — on an instance that cannot write (5091, 5092); `?dry` on the page is a request mode on an instance already checked to use a database copy, not a protection: it is never opened on top of the working instance (article 25), and the database name and `ForceDry` are checked in the start log; writing ones (a question, a flight, «Назад») — on an instance that writes to its own database copy `atlas_try` (`product-test-write`, 5093; article 25). Nothing but the tests writes to `atlas_test`. **Do not click in the working sky when checking** — that is how an opened star was written by mistake on 8 December.
- Before the sky is opened on the dev server, check where its proxy points (`ATLAS_API` in the Vite start log) and the start log of exactly that instance: for reading scenarios — `atlas_test` and `ForceDry=true`, for writing ones — `atlas_try` and writing allowed. The working instance (5090) is never a proxy target.
- What is checked: errors in the console, the 15-second measurement on the `?meter` panel against the thresholds of F001 (clarification 16), startup in the full tier on `localhost` and in the simple tier over `http://<the PC's home address>` — on the sky's dev server listening on all addresses, or on `product-test-phone` of spec B002 (a database copy, `ForceDry`); instances 5091–5093 listen on loopback only. `localhost` hides secure-context faults. Phone width.
- A run from the phone (B002 1.1): `product-test-phone` takes the working product's port 5090, so the working product is stopped for that time; `atlas_test` and `ForceDry=true` are checked in the start log; the phone opens `http://<home address>:5090/?dry`. Saving an answer and opening it again are not checked from the phone — that is `product-test-write` (5093) on the PC. On the iPhone the author checks what emulation cannot show (ADR 0006, addendum 2, "What to verify"): start and first frame in Safari, speed at once and after 15 minutes, the nebula, context loss.
- Beauty is judged by the author by eye. The assistant shows a screenshot and does not call the picture beautiful itself.
- Unit tests are for the pure logic of `game`: camera, placement, trail.

## 6. What we do not do

| We do not do | Instead |
|---|---|
| Game state in the markup (DOM) or in three.js objects | State in `game`, the others read it |
| Creating objects in the frame loop | In advance, and reuse |
| Text on the canvas | Markup (DOM) on top of the canvas |
| Data hard-coded into the client | `/api` |
| Libraries from external addresses | In the build |
| A technique "as in web design": cards, grids, page shadows | Game-design rules |
| An effect for its own sake that drops frames on the phone | A quality tier, or giving it up |
| Probe code — as a copy or as a model of structure | From scratch; probes for the picture only **[D, §82]** |

## Open

- The picture: the model is probes 015 (version 3) and 021; what of the "Maximum" of probe 022 will be needed is open.
- The author has not assessed convenience on the phone.
