# Probe 021 — the ceiling of the picture on the web

- **Date:** 9 December 2026
- **Status:** closed. The author (discussion 2, §68–69): "the quality itself reaches the bar", "the model's quality is good"; no 3D model is required, the player's ship is an idea. Next — a probe of the picture's maximum
- **Question:** is a browser enough for a high-quality picture — both the sky and the models — or is a desktop engine needed?
- **Russian version:** [`021-web-graphics-ceiling.ru.md`](021-web-graphics-ceiling.ru.md)

The author's words: the current picture "falls far short", the author is thinking about an engine (discussion 2, §64); the client stack is to be approved "for high-quality 3D graphics on the front end (both the models themselves and in general)" (§67). The analysis [`analysis/web-3d-or-desktop-engine.en.md`](../analysis/web-3d-or-desktop-engine.en.md) proposed showing rather than arguing: one scene on the modern web, judged by the author's eye.

![Overview: the star with its corona, the compass, the constellation, the nebula, the band of the Milky Way](img/021-full-overview.jpg)

## The answer in short

- **Everything asked for was built in the browser, and it runs fast.** A volumetric nebula, 400 thousand stars computed on the GPU, a star with a boiling surface and a corona, a loaded model with real materials, bloom, depth of field, anti-aliasing.
- **Speed on the author's PC (RTX 3080), full tier:** a frame costs 4.8 ms at 1920×1080 and 8.7 ms in 4K. The budget for 60 frames per second is 16.7 ms; the margin is twofold or more.
- **The simple tier (WebGL 2, for old browsers and weak phones) works**, with a visibly poorer picture: a softer, coarser nebula, five times fewer stars, no depth of field.
- **What the web did not give** — listed below. Mainly: no ray tracing and no global illumination, the nebula casts no shadows and does not light the model. In a sky of stars and nebulae this barely shows; in scenes with many models and complex light it does.
- **Whether this is enough is the author's call, by eye.** The assistant's view: the ceiling of the picture is now set by time and taste, not by the platform.

## How to look at it

On the PC: in the Claude app, the `graphics` configuration in `.claude/launch.json`, address `http://localhost:5084/`. Better open that address in Chrome or Edge: the app's built-in browser gives a page in the background almost no frames.

From the phone on the same Wi-Fi: `http://192.168.0.3:5084/`. The firewall rule was added on 9 December with the author's consent (the same script as for the service: `prototype\service\tools\open_for_phone.ps1 -Port 5084`, undo with `-Undo`). It works while the `graphics` configuration runs on the PC.

Controls: drag to turn the sky (it keeps turning by inertia and slows down by itself); wheel or pinch to come closer or move away; click a star to fly to it; after six seconds without input the sky turns slowly by itself (one turn takes about three minutes). The name of the current star is always shown, the others under the cursor (§46).

The corner panel: tier, resolution, frame time. Buttons: "Full · WebGPU", "Simple · WebGL 2", "15 s run" (a fly-around measuring real frames on screen), "Frame cost" (300 frames back to back, each waiting for the GPU).

## What was built

One scene, no service and no database; the eight named stars are made up. The code is one-off, in `prototype/graphics/`:

| What | How | File |
|---|---|---|
| Build | Vite 8.4, TypeScript 7.0 (strict), three.js 0.187 | `package.json`, `vite.config.ts` |
| Rendering | `WebGPURenderer`: WebGPU, and WebGL 2 where it is missing. Shaders in TSL: one code for both | `main.ts` |
| Frame | HDR inside the frame → nebula → depth of field → bloom → ACES tone mapping → screen. Anti-aliasing: MSAA 4× (full) or FXAA (simple) | `main.ts` |
| Background stars | 400 thousand (simple tier: 80 thousand). Position, colour and brightness come from a compute shader on the GPU: a Milky Way band, few bright and many faint stars, orange to blue. They twinkle, each at its own pace; the whole sphere turns very slowly | `stars.ts` |
| Nebula | A 192³ volume made by a compute shader (simple tier: 64³ on the CPU). A ray goes through every screen pixel in 72 steps (simple: 26) and stops at the nearest object, so stars and models sit inside the cloud correctly. It glows by itself, is lit by the star, and dust absorbs. It moves (§69): the gas is carried along a swirl by a flow map — two samples half a cycle apart take turns, so the motion goes on forever and the volume does not tear; fine noise drifts through the gas and eats into its edges, which billow (full tier only, evaluated only near the edges of the gas) | `nebula.ts` |
| The star — procedural model | Surface: granulation cells, turbulence, spots, limb darkening. A corona with streamer rays. All in shaders: the surface boils, the corona's rays run outward | `sun.ts` |
| Loaded model | Brass compass "Seadogs Compass", Benny Weimer, Poly Haven, CC0; glTF 2.0, 2k textures (colour, normals, roughness and metalness), 8.4 MB. Downloaded with the author's permission; not in git, `fetch_model.py` downloads it | `compass.ts` |
| Model lighting | A point light from the star and an HDR environment built from the scene's own colours (nebula, the star's glow). No separate HDR map was downloaded | `compass.ts` |
| Constellation | Eight stars with glow and spikes (the spikes turn slowly, the stars breathe), links as thin lines, names in Russian | `constellation.ts` |
| Camera | Soft, with inertia: velocity instead of position, damping, a spring for flights | `camera.ts` |
| Two tiers | Full — WebGPU; simple — WebGL 2. Chosen automatically or by `?tier=full` / `?tier=simple` | `tier.ts` |
| Measurement | Frame time on screen; frame cost without waiting for the screen; GPU time (where the browser reports it) | `meter.ts`, `main.ts` |

![The compass: brass, normal maps, environment reflections, rim light from the star](img/021-full-compass.jpg)

![The star up close: granulation, spots, limb darkening, corona](img/021-full-star.jpg)

![The nebula and the constellation from afar](img/021-full-nebula.jpg)

## Measurements

The author's PC: RTX 3080, the Claude app's built-in browser (Chromium), 9 December 2026. "Frame cost" — 300 frames back to back, each waiting until the GPU has finished. This is what a frame costs, independent of the monitor's refresh rate.

| Tier | Resolution | Mean | Median | 95% of frames faster than | Worst |
|---|---|---|---|---|---|
| full, WebGPU | 1920×1080 | 4.8 ms | 4.3 ms | 6.3 ms | 17.2 ms |
| full, WebGPU | 3840×2160 | 8.7 ms | 8.5 ms | 10.2 ms | 21.2 ms |
| simple, WebGL 2 | 1920×1080 | 2.2 ms | 1.8 ms | 6.6 ms | 11.3 ms |
| simple, WebGL 2 | 3840×2160 | 5.9 ms | 5.5 ms | 8.1 ms | 9.7 ms |

Also:

- **On screen:** while the browser pane was visible, at 1024×768 the counter showed 4.6 ms between frames (about 220 frames per second).
- **After the animation (§68–69)** — the nebula flows and billows, the stars twinkle: 6.7 ms at 1920×1080 (95% of frames faster than 8.4 ms). The fine noise at the edges of the gas costs most: without limiting it to the edges it cost 13.5 ms.
- **The first frame** comes 0.9–2.8 s after opening: shaders are being compiled.
- **The nebula on the CPU** (simple tier, 64³) takes about 0.3 s; a 112³ volume on the CPU took 0.8–2 s. That is why the full tier makes the nebula on the GPU.

![Simple tier, WebGL 2: the same view, a coarser nebula, fewer stars](img/021-simple-nebula.jpg)

## What the web did not give

- **Ray tracing and global illumination.** Browsers have no hardware ray tracing. The model is lit by one point and the environment; light does not bounce between objects.
- **Shadows.** The scene has none. three.js can cast shadows from the star onto models, but they were not part of the probe. Real-time shadows from nebula clouds are expensive in an engine too.
- **The nebula does not light the model.** The model's environment is built from similar colours, not from the nebula itself: the nebula is drawn after the scene, as frame processing.
- **Light inside the nebula has no self-shadowing:** the cloud is lit by the star by distance, without rays through the dust. This is possible on the web too, at the cost of ray steps.
- **HDR output to the monitor** is not used: the picture is compressed to the screen's ordinary range.
- **The simple tier (WebGL 2)** has no compute shaders that write to textures: the nebula is made on the CPU, coarser.
- **three.js details found on the way.** The scene pass is redrawn once per animation frame. Frames drawn by hand (measurement, shots) must advance the frame counter themselves. Otherwise the measurement covers only the frame processing without the scene: that is what happened first, and the first numbers (2.7 ms in 4K) were wrong. And a page in a background tab gets almost no frames: a correct measurement needs an open browser window or the "Frame cost" button.

## What was not checked

- **The author's phone.** The address is open, but nobody has opened the scene from a phone; whether it has WebGPU is unknown.
- **The author's Chrome or Edge on the monitor** at its real refresh rate. The measurements are from the app's built-in browser.
- Safari, Firefox, iPhone; the phone heating up over a long session; memory use.
- Many models at once. The probe has one model; a hundred star models with materials is a different question.
- **Taste.** The assistant picked the colours, brightness and shape from screenshots; the author has not looked.

## What the author said

Discussion 2, §68, 9 December:

- "everything seems beautiful, but it feels like animations are missing. neither the fog nor the stars themselves. the rotation speed is too high when it turns by itself" — motion was added (see the table above), the idle turn slowed down.
- "the model's quality is good" — about the compass.

§69:

- "the flying dust looks bad" — the dust is removed.
- "I'd like the nebula to be animated. maybe it needs a different model" — the nebula has a new model of motion (see the table).
- **"the quality itself reaches the bar. I'd like to test the maximum of what we are capable of".**
- **"the player's ship can in principle be added as an idea".**

## What next

1. [ADR 0006](../adr/0006-frontend-stack.en.md) is accepted for the platform and the rendering stack (the assistant's reading of "reaches the bar", §69).
2. A probe of the picture's maximum — by the author's words "test the maximum of what we are capable of".
3. Nobody has opened the scene from a phone yet.

## What goes into a spec

When the spec of the sky comes, it gets: two quality tiers, the frame-processing chain, the nebula on the GPU, the rule "frames drawn by hand advance the frame counter".
