# ADR 0006 — The client stays on the web; the stack of the sky

- **Status:** accepted. The grounds differ by part *(refined on 10 December after the blind GPT check)*: (1) the client stays on the web — the assistant's reading of the author's assessment of probe 021 (§69: "the quality itself is up to it"), the author may cancel it; (2) the technical stack (TypeScript, three.js, TSL, Vite, Preact) — the assistant's decision under article 18 of the constitution (§88): technical ADRs are accepted by the assistant after a blind check; the requirement of §67 "the author approves" applied before §88; (3) **addendum 1 — the author's decision (§111, 10 December 2026): WebGPU only, no fallback to WebGL 2 and no simple tier**, the phone over https. See the end of the document
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §64): "choose the stack for the front end yourself"; the atlas is a three-dimensional game (§44); the application is opened from a phone over the home network (the author's decision); "the stack has to be approved for high quality of 3D graphics on the front end (both the models themselves and overall)" (§67); for addendum 1 — §111 and article 26 of the constitution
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

The main text above is not rewritten. Where it speaks of a fallback to WebGL 2 and of two quality tiers, this addendum applies. Written by Fable; GPT has not checked it.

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

- The author's phone gives no WebGPU, or the full tier is too slow on it — the author decides anew: a phone without the sky, or a lighter tier on the same WebGPU. WebGL 2 comes back only on the author's word: that is an amendment to article 26.
