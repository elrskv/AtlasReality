# ADR 0006 — The client stays on the web; the stack of the sky

- **Status:** accepted. The grounds differ by part *(refined on 10 December after the blind GPT check)*: (1) the client stays on the web — the assistant's reading of the author's assessment of probe 021 (§69: "the quality itself reaches the bar"), the author may cancel it; (2) the technical stack (TypeScript, three.js, TSL, Vite, Preact) — the assistant's decision under article 18 of the constitution (§88): technical ADRs are accepted by the assistant after a blind check; the requirement of §67 "the author approves" applied before §88; (3) **addendum 1 — the author's decision (§111, 10 December 2026): WebGPU only, no fallback to WebGL 2 and no simple tier**, the phone over https; (4) **addendum 2 — the author's decision (§124, 11 December 2026): §111 is reversed for the phone — a simple tier on WebGL 2 over http stays for the phone, on the PC — WebGPU**; the technical decisions of addendum 2 are the assistant's choice under article 18 and passed the blind GPT check of 11 December (`data/cross_check/20261211-010946-adr.json`, outside git; the review is in the commit with the fixes). See the end of the document
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §64): "choose the stack for the front end yourself"; the atlas is a three-dimensional game (§44); the application is opened from a phone over the home network (the author's decision); "the stack has to be approved for high quality of 3D graphics on the front end (both the models themselves and overall)" (§67); for addendum 1 — §111 and article 26 of the constitution; for addendum 2 — §124 and article 26 (version 0.11)
- **Russian version:** [`0006-frontend-stack.ru.md`](0006-frontend-stack.ru.md)

## Context

The sky of probe 017 is one 88 KB HTML file, three.js r128 from an external address, no build. For the author the picture is not good enough for the product, and the author is thinking about a desktop application on an engine (§64). The analysis is [`../analysis/web-3d-or-desktop-engine.en.md`](../analysis/web-3d-or-desktop-engine.en.md): the picture is held back by the prototype, not by the web; an engine costs the phone, text and the speed of work.

## The author's requirement (§67)

The client stack is approved with high-quality 3D graphics in view — both the models themselves and the picture as a whole. The author approves it.

What this changes (the assistant's reading):

- Before, this ADR was the assistant's choice that the author could cancel. Now it is a proposal that awaits approval.
- The analysis looked at a sky without models: stars, nebulae, lines, text. Models add materials, lighting and the models themselves — and those have to come from somewhere.
- **Models on the web:** the glTF 2.0 format with physically based materials, lighting from an HDR environment, compressed textures and meshes, levels of detail — three.js can do all of this. An engine is ahead where global illumination, ray tracing and a ready-made editor with an asset store are needed. This is from the assistant's memory, not verified by a probe.
- **The main cost of models is not the platform but the models themselves.** There is no artist. The sources: procedural (a star, a planet, a nebula are written as a shader), ready-made ones under a free license, AI-generated ones. A model for every knowledge is impossible with two million of them; a model per kind of knowledge, per area or for celestial bodies is possible.
- The author has not said what exactly has to be a model. Both the stack and the amount of work depend on the answer.

## Decision

The platform — by the author's assessment (§69), the stack — by the assistant under article 18 (see "Status").

- **The client is a web page** served by the service. The phone stays.
- **TypeScript**, strict mode.
- **three.js of the current version**, rendering through WebGPU with an automatic fallback to WebGL 2. Shaders are written in TSL, the node language of three.js: one shader works in both modes. *(The fallback to WebGL 2 is cancelled by addendum 1.)*
- **The build is Vite.** All libraries are in the build, there are no external addresses: the sky works without the internet.
- **Windows and text are ordinary markup (DOM) on top of the canvas**, on Preact with signals. Text is drawn by the browser, not by the graphics card.
- **The client is thin:** it only draws and calls `/api`. There is no data in it.

## Why this way

- **three.js, not Babylon.js.** The sky is already written on three.js: the camera, movement and ways are carried over, not written anew. Babylon.js is richer in ready-made things (volumetric light, a material editor), and it is the fallback choice if shaders on three.js turn out to be too expensive. *(Correction of 10 December, blind GPT check: "carried over" was written before article 27 (§74). The probes' code is not carried into the product — the sky is written from scratch. The argument holds in another form: probe 021's techniques were proven on three.js and TSL, their cost there is known and need not be learned again; on Babylon.js the volumetric nebula, the light and the frame chain would have to be proven by a probe once more.)*
- **Preact with signals, not React.** The interface is thin — the question field, the answer window, the card, the trail. State comes from the game loop dozens of times a second; signals update one label without re-rendering the tree. The API is the same as React's.
- **No ready-made web engines with an editor** (PlayCanvas): the scene is assembled by code and by data from the database; a scene editor is not needed.

## What was turned down

- **A desktop application on Godot, Unity or Unreal** — see the analysis. Probe 021 showed the picture on the web; the author: "the quality itself reaches the bar" (§69).
- **React Three Fiber.** Convenient for pages with 3D; to a game with its own loop and its own shaders it adds a layer between the code and the frame.
- **One file without a build, as in the probe.** It does not scale beyond a prototype and keeps the library at an external address.

## Consequences

- **The build needs Node.js** on the development PC. The service does not need it at run time: the service serves ready-made files.
- Two quality tiers: full (WebGPU) and simple (WebGL 2). The tier is chosen automatically. *(Cancelled by addendum 1: there is one tier.)*
- The code rules are in [`../code-design/frontend.en.md`](../code-design/frontend.en.md).

## When to revisit

- If the picture or the models do not satisfy the author and the cause turns out to be the platform, not the techniques — a client on Godot on top of the same `/api`.
- The author has named what has to be a model, and it requires an editor and ready-made sets of models — compare with an engine once more. For now no model is required; the player's ship is the author's idea (§69).
- The phone is no longer needed — then an engine has one cost fewer.

## Addendum 1 — WebGPU only, no fallback to WebGL 2 (§111, 10 December 2026)

The main text above is not rewritten. Where it speaks of a fallback to WebGL 2 and of two quality tiers, this addendum applies. Written by Fable; GPT has not checked it. *(11 December: for the phone and the simple tier it is cancelled by addendum 2, §124; what stands is in the table there.)*

**[D, §111]** The game is meant for devices with a graphics card. The sky is drawn only on WebGPU; the simple tier on WebGL 2 is removed. The phone in the home network opens the sky over https. The principle is article 26 of the constitution (version 0.9).

The author chose the first of the assistant's three options: "if 1 is recommended, let's take it". Turned down: WebGPU on the PC and the simple tier for the phone; the PC only.

### The assistant's proposals

How the client carries out the decision. Hypotheses; the author can cancel them.

- **No silent fallback.** By default three.js itself moves to WebGL 2 when the browser gives no WebGPU, and reports nothing. The client prevents this with two checks:
  1. before creating the renderer the client itself gets a WebGPU adapter and device from the browser (`requestAdapter`, `requestDevice`). The device's features are those of three.js's list (`GPUFeatureName`) the adapter has, as `WebGPUBackend` itself requests them (`timestamp-query` among them, for the frame cost); where there is no `timestamp-query`, the frame cost is measured by frames back to back waiting for the GPU queue (`onSubmittedWorkDone`). No WebGPU, no adapter given, or the device not created — the renderer is not created, the message is shown;
  1a. the renderer is assembled with no fallback path at all: three.js's base `Renderer` with a `WebGPUBackend` on that device and the node library `StandardNodeLibrary`. `WebGPURenderer` is not used — it hangs a fallback `WebGLBackend` itself (`getFallback`), and if `WebGPUBackend.init` failed three.js 0.187 would request `webgl2`. The base `Renderer` has no fallback: a failed start is an error, the client shows the message. Besides the fallback, `WebGPURenderer` adds only the node library (the client assigns it after construction) and the flag `isWebGPURenderer`; the flag will be absent — `BatchedMesh`, `KTX2Loader`, `ViewHelper`, `LightProbeGrid`, `EXRExporter` and `KTX2Exporter` recognise the renderer by it (the list as of three.js 0.187); the sky uses none of them, and taking one up is a reason to revisit this item;
  2. after the renderer has started it checks that the renderer really runs on WebGPU. If it is WebGL — the renderer is released, and the outcome is the same as in item 1.
  Three cases are checked: no WebGPU; an adapter but no device; a device but `WebGPUBackend.init` fails. In all of them — the message and not a single request for a `webgl2` context (`HTMLCanvasElement.getContext` is stubbed in the test). *(Refined on 10 December after the blind GPT checks.)*
- **A clear message instead of the sky.** There is no reduced picture. The wording of the message, and whether it tells the causes apart (a browser without WebGPU; the page opened over http; the graphics card gave no adapter), belong to spec F001 1.1.
- **A flag in the address bypasses nothing:** `?tier=simple` ceases to exist, and there is no parameter that turns WebGL on.
- **TSL stays.** The argument "one shader works in both modes" no longer applies; TSL is the shader language of three.js for WebGPU. Compute shaders can now be used without a spare path on the processor.
- Whether three.js has a setting that forbids the fallback by itself has not been checked; the check after start is needed in any case.

### Consequences

- **The simple tier goes entirely:** `?tier=simple`, the nebula volume on the processor, FXAA smoothing without MSAA, its numbers (80 thousand backdrop stars instead of 400 thousand, a 64³ volume instead of 192³, 26 ray steps instead of 72, a pixel ratio limit of 1.25 instead of 2) and its frame target (33 ms). When — is decided by spec F001 1.1 after the author's approval. *(Refined on 10 December after the blind GPT check:)* the requirements of F001 1.0.1 for the simple tier are cancelled by article 26 — the constitution stands above a spec: no new work on the simple tier, no acceptance in it. Once F001 1.1 is approved, the first task is the WebGPU-only start: `?tier=simple` and the automatic fallback are switched off in the product build; the unreachable code of the simple tier stays until the phone is checked and is removed right after. The phone is checked on a build that already starts on WebGPU only.
- **The phone needs two things.** The first is https on the home network address: over http the browser gives no WebGPU (only https and localhost). This is the work of spec B002. The second is a browser with WebGPU.
- **Risk: the author's phone and browser have not been named.** Whether it supports WebGPU and can carry the full tier (the 16.6 ms target is set for the PC with an RTX 3080) is unknown. If not — the phone shows the message instead of the sky until the author decides otherwise. So WebGPU on the phone is checked first, as soon as spec B002 gives https, on a WebGPU-only build. Two outcomes, separately: (a) whether WebGPU starts; (b) the frame time by criterion 10 and clarification 16 of F001 (the median of the 15-second measurement up to 34.3 ms) — at once and again after 15 minutes in the sky, to see slowing from heat. If it does not start — the conflict with article 26 and article 8 (a phone without the sky) goes to the author; if it starts but is slower than the threshold — also to the author, before F001 is accepted: lighten the picture or accept the phone as it is. *(Refined on 10 December after the blind GPT checks.)*
- **A WebGL-only machine** (an old graphics card, a browser without WebGPU, WebGPU switched off) gets the page and the message. There is no sky; and there is no game without the sky.
- **Testing without a screen.** An automated check needs a browser with WebGPU. Headless Chrome with a graphics card works on the author's PC. A browser without a graphics card will not show the sky — it will show the message, and that too is an outcome that can be checked.
- The standard [`../code-design/frontend.en.md`](../code-design/frontend.en.md) is edited together with F001 1.1.

### When to revisit

- The author's phone gives no WebGPU, or the full tier is too slow on it — the author decides anew: a phone without the sky, or a lighter tier on the same WebGPU. WebGL 2 comes back only on the author's word: that is an amendment to article 26. *(The author has said that word: §124, addendum 2.)*

## Addendum 2 — a simple tier on WebGL 2 for the phone; WebGPU on the PC (§124, 11 December 2026)

The main text and addendum 1 are not rewritten. Where addendum 1 says there is no WebGL 2 and no simple tier, this addendum applies; what stands of addendum 1 is in the table below. Written by Fable; the blind GPT check of 11 December found two blockers and four major points, all accepted and applied: the simple tier switches on by itself only on a page without a secure context (the phone), a fallback for the whole frame chain, the phone's thresholds from F001, what the frame cost measures, the cost of http.

**[D, §124]** "we are stopping all work targeting the phone's GPU. a simple mode has to stay for the phone on the web". No work goes into the phone's GPU; a simple tier stays for the phone on the web; on the PC the sky is drawn on WebGPU. Article 26 of the constitution, version 0.11. This reverses §111 for the phone.

**The product-owner session's reading (the author can correct it):** the simple tier is the WebGL 2 rendering that F001 1.1 switched off (task T40) without deleting the code. It needs no secure context: the phone opens the sky over `http://` on the home network, with no certificates and no https.

### The assistant's decisions

How the client carries out the decision. The assistant's choice; the author can cancel it.

**1. The client chooses the tier — once, before the renderer is created, by how the page was opened.**

- **`simple` by itself** — only on a page without a secure context (`window.isSecureContext === false`): that is the entry over `http://<home address>`, the phone on the home network (and the PC when it is opened that way for a check). The browser gives no WebGPU there at all; `navigator.gpu` is not asked.
- **`simple` on request** — `?tier=simple` (below).
- **`full`** — in every other case, that is on a secure page: the PC on `localhost`. The order of addendum 1, item 1. If it fails — no `navigator.gpu`, `requestAdapter` returned `null`, a software adapter (`isFallbackAdapter`), `requestDevice` rejected, the renderer did not start — **a message with the link "open in the simple mode"**, not a silent fallback (the item below). Article 26: on the PC the sky is drawn on WebGPU; the simple tier is for the phone on the web. An automatic fallback of the PC to WebGL 2 would widen the article — that is the author's call.
- **Not by the browser's name.** The client does not find out whether this is a phone: the sign is the secure context, which is what tells the phone's entry apart. Turned down: telling a phone by `User-Agent` or by touch — unreliable (an iPad calls itself a Mac). A phone on a secure address gets `full` or the message with the link; that case is neither checked nor supported — no work goes into it.
- The cause of the choice goes to the console, the tier is shown on the `?meter` panel.
- **`?tier=simple` works in the product build.** The parameter only lowers: with it the client does not ask for WebGPU at all. There is no parameter that raises the tier. It is needed to check the simple tier on the PC, where `localhost` is a secure address and the tier comes out `full` by itself.
- **On a secure page WebGPU gave no device, or the renderer did not start on it — a message, not a silent fallback.** The message carries a link "open in the simple mode" (the same page with `?tier=simple`). The reasons: on the PC this is a fault, and quietly simplifying the picture would hide it; the canvas is already bound to a `webgpu` context and cannot give `webgl2` — a page reload is needed, and the link does it. The phone on the home network is not affected: over `http://` it is not offered WebGPU. Turned down: an automatic fallback that recreates the canvas.
- **The simple tier, but the browser gave no WebGL 2** — a message instead of the sky, without the link. The full tier never asks for `webgl2`, so on the PC this case looks like a WebGPU failure: the message with the link; if the link does not open either — the message without the link. The wording of the messages belongs to spec F001 1.2; the advice about https leaves the text.

**2. The simple tier is drawn by `WebGPURenderer({ forceWebGL: true })`, as now.** The materials and the frame chain are written in TSL and work only in three.js's common `Renderer`; `WebGLRenderer` would need a second set of shaders in GLSL and a second frame chain — two skies instead of one. The main text's argument "one shader works in both modes" applies again. `WebGPURenderer`'s fallback path takes no part here: the backend is WebGL from the start. The full tier is assembled as before — the base `Renderer` with a `WebGPUBackend` (addendum 1, item 1a). WebGL 2 has no compute shaders: whatever a compute shader does in `full` is, in `simple`, either computed on the processor (the nebula volume) or absent (the light volume) — this is recorded in `TIER_LOOK`. The client creates the `webgl2` context itself and hands it to the renderer (`WebGPURenderer({ canvas, context, forceWebGL: true })`): the type of the frame targets is fixed in the constructor, and the `EXT_color_buffer_*` extensions must be read before it (F001 1.2 plan; clarified 11 December).

**3. What stands of addendum 1.**

| Addendum 1 | Now |
|---|---|
| "No silent fallback" | **Stands** in a new form: the client chooses the tier, openly; three.js never changes the tier by itself |
| Not a single request for a `webgl2` context | **Stands for `full`**: once `full` is chosen, `webgl2` is not requested, a failed start included. In `simple`, conversely, `webgpu` is not requested |
| The `full` renderer has no fallback path (item 1a) | **Stands** |
| The check after start (item 2) | **Stands and becomes two-sided**: `full` must run on `WebGPUBackend`, `simple` on `WebGLBackend`; anything else is a failed start |
| `?tier=simple` only on the dev server; "a flag in the address bypasses nothing" | **Replaced**: item 1 |
| "A message instead of the sky" where there is no WebGPU | **Replaced** for a page without a secure context (the phone): the simple tier. On a secure page (the PC) it **stands**, with a link to the simple tier (item 1) |
| The simple tier goes entirely, its code is removed after the phone is checked | **Cancelled**: it is product code, under the standard of the sky and `npm run check` |
| The phone needs https and a browser with WebGPU; the WebGPU check on the iPhone | **Cancelled** (§124) |
| A WebGL-only machine gets the message | **Stands** on a secure page, now with the link "open in the simple mode"; no automatic fallback of the PC to WebGL 2 (item 1) |

**4. Secure context: the simple tier does not rely on it.**

- Today the client takes from the browser: `navigator.gpu` (only on a secure page; the tier is chosen by the secure context, item 1), `sessionStorage` and `navigator.vibrate` (both work over `http://`; an iPhone has no vibration, its presence is already checked).
- **The submission id of a question (F001 1.2; B001 1.3, clarification 17)** — a version 4 UUID from 16 bytes of `crypto.getRandomValues`; `crypto.randomUUID` does not exist outside a secure context. The format for the service is the same.
- **The rule:** the client's common code uses no browser feature that is available only in a secure context: `crypto.randomUUID`, `crypto.subtle`, `navigator.clipboard`, a service worker, `navigator.storage`, `navigator.locks`, `navigator.wakeLock`, `navigator.share`, motion sensors. `crypto.randomUUID` is forbidden by a linter rule. If something from the list is needed — only with a presence check and a working path without it.
- **The simple tier has to be checked over `http://<home address>`, not only on `localhost`:** `localhost` is a secure address and would hide such a fault.

**5. The meter panel in the simple tier.** The frame time and the 15-second measurement need no GPU device and work as they are; the phone's thresholds (F001, criterion 10, clarification 16) are checked by the 15-second measurement. The frame cost:

- the extension `EXT_disjoint_timer_query_webgl2` is there (desktop Chrome) — the renderer is created with `trackTimestamp`; the panel shows the same number as in `full` — the time from the start of drawing a frame to the end of the GPU's work — and the timer query gives the exact moment of the end;
- it is not (Safari does not have it, by the assistant's memory) — the client waits for the GPU with a WebGL 2 sync object: `fenceSync` after the frame and polling `clientWaitSync` with a zero wait on a timer, not on the screen's frame; the number on the panel is marked as coarse. The context is taken by `canvas.getContext('webgl2')` — it returns the one already created, no three.js internals are needed;
- the sync object failed or did not complete within a second — the panel says the frame cost is not measured here. The panel shows no guessed numbers.

Turned down: `gl.finish()` and reading a pixel — they block the page's thread and measure something else; three.js's private `_clientWaitAsync` — it polls once per screen frame.

### Consequences

- **The other side.** The API contract does not change: the submission id is the same UUID. The service needs `http://` on the home address with no certificates, and that address among its own origins — spec B002 1.1. For the sky — spec F001 1.2: the item on tiers, clarifications 12 and 17, criteria 9 and 10, the phone's thresholds (criterion 10, clarification 16).
- **The cost of http.** The simple tier makes http on the home address possible, but http means no encryption and no proof that it is the service answering: it is visible on the home network, and the trail cookie and the writing addresses travel in the clear. What that means and which measures apply is in B002 1.1, section "Who is on the home network"; writing over the home address is switched on only with the author's approval of B002 1.1, not by this ADR.
- **The standard of the sky** (`../code-design/frontend.en.md`, section 1 and the "Frame" rule) is edited together with F001 1.2: two tiers, chosen by the page's secure context.
- **The product build carries both three.js backends.** The build grows; on a home network that is no cost.
- **Two tiers mean checking the picture twice.** Every new technique of the sky says what it does in `simple`: draws the same, draws simpler, or does not draw.

### What to verify

By tests (`getContext` and `navigator.gpu` are stubbed):

1. a page without a secure context → `simple`, neither `navigator.gpu` nor a `webgpu` context is asked for;
2. a secure page: no `navigator.gpu`, a `null` adapter, a software adapter, a rejected `requestDevice` → the message with the link, not a single `webgl2` request;
3. a secure page, a device, but `WebGPUBackend.init` fails → the message with the link, not a single `webgl2` request;
4. `?tier=simple` on a machine with WebGPU → `simple`, `requestAdapter` is not called;
5. `simple`, `webgl2` is not given → the message without the link;
6. the submission id is a version 4 UUID when `crypto.randomUUID` is absent;
7. `simple` with neither `EXT_color_buffer_half_float` nor `EXT_color_buffer_float` (a stubbed `getExtension`) → the fallback chain is chosen: the scene in `RGBA8`, no `BloomNode` (the stars' glow comes from their own halos), and drawing a frame is called; that real WebGL 2 draws a first frame with it is checked in the browser with `?tier=simple&chain=rgba8`. On the dev server the fallback chain can be switched on on the PC too — `?chain=rgba8`, in `simple` only (on the PC together with `?tier=simple`; no effect in the product build) — to look at it.

On the PC, by the tester: the sky over `http://<home address>` in desktop Chrome — the tier is `simple` by itself, the scenarios of F001 pass, the console has no errors; on `localhost` — `full`. The frame cost in both tiers is the whole time from the start of drawing a frame to the end of the GPU's work (as in `meter.ts`), not the GPU's busy time; the timer query only tells when the GPU finished. The WebGL 2 sync object gives the same time more coarsely (polling on a timer adds delay): its number on the panel is marked "coarse" and is not part of acceptance — the frame rate is accepted only by the 15-second measurement. Comparing the sync object with the timer query in Chrome shows the polling delay; it says nothing about accuracy in Safari.

On the author's iPhone, Safari, over `http://<home address>` — emulation on the PC (§123) does not show this:

1. **The start and the first frame:** the sky opened in `simple` and drew a frame. The frame chain draws into `RGBA16F` targets — its own (the scene) and others' (`BloomNode` of three.js 0.187 makes its own `HalfFloatType` targets). In WebGL 2 one can draw into `RGBA16F` if `EXT_color_buffer_half_float` or `EXT_color_buffer_float` is there. With neither, `simple` has a fallback chain: the scene in `RGBA8`, no `BloomNode`; chosen by the extensions before the first frame. Checked by test 7 and by eye on the PC with `?chain=rgba8`; this is work for F001 1.2.
2. **Speed — the thresholds of F001, criterion 10 and clarification 16:** the median of the 15-second measurement at most 34.3 ms, the 99th percentile at most twice that; at once and after 15 minutes in the sky (heat), with the same thresholds. 3.6–4.7 ms on the PC say nothing about the phone. If it does not fit — the levers in order: the nebula at half resolution, fewer ray steps, a pixel ratio limit of 1.0, fewer backdrop stars; all of them numbers of `TIER_LOOK`.
3. **The nebula.** In the simple tier it is faint; the gain (`nebulaGain`) and the number of steps are tuned against the shot `docs/probes/img/021-simple-nebula.jpg`, then the author looks at it on the phone's screen. Beauty is judged by the author.
4. **Context loss:** put Safari in the background, lock the phone, come back. Safari may take the WebGL context away; the sky must come back or offer a reload — the behaviour is set by F001 1.2.

### Debt

- The simple tier is tuned for the PC only so far: a faint nebula, the numbers of `TIER_LOOK.simple` from probe 021 — until the check on the iPhone.
- The frame cost by a sync object is coarse; Safari has no exact way.
- Android is not checked: there is no phone (F001, clarification 17).

### When to revisit

- The simple tier on the iPhone does not fit the thresholds of F001 (criterion 10) after all the levers, or the nebula cannot be made acceptable — the author decides: a simpler picture, or a phone without the nebula.
- The author wants the full picture on the phone again — that is an amendment to article 26 and a return to https (addendum 1).
- three.js removes the WebGL backend from the common `Renderer` — the simple tier loses its footing; then the three.js version is pinned and the decision is revisited.
