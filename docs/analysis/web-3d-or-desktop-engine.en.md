# Analysis 03 — web or a desktop application on an engine

- **Date:** 8 December 2026
- **Status:** an analysis requested by the author (discussion 2, §64). The author has not read it; everything is the assistant's proposals
- **Russian version:** [`web-3d-or-desktop-engine.ru.md`](web-3d-or-desktop-engine.ru.md)

The author's question: how capable the web is at 3D and graphics; whether to make a desktop application on an engine instead, to raise the quality of the picture. In the author's words, the current picture is not good enough for the product.

## The short answer

1. **The picture is currently limited by the prototype, not by the web.** The sky is written on three.js version r128 — that is April 2021; the current release is r187, of October 2026. The sky has spheres, lines and a single bloom. That is a small part of what a browser can do today.
2. **For this game the web gives the same class of picture as an engine.** The sky of the atlas is glowing stars, nebulae, lines, text. All of this is done with shaders and post-processing, and in a browser they are the same. An engine is stronger at what the atlas does not need: photorealism, ray tracing, large worlds with textures.
3. **An engine is expensive in other ways:** the phone, text and the speed of work. Details are below.
4. **Proposal:** the client stays on the web. The picture is raised by a graphics probe on a modern stack; the author looks at it with their own eyes. If it does not satisfy and the cause turns out to be the platform — a client on Godot on top of the same service. The service does not depend on this choice.

## What a browser can do today

A browser has two ways to draw 3D: WebGL 2 (the old one, available everywhere) and WebGPU (the new one, close to how games work with the graphics card).

| Where | WebGPU |
|---|---|
| Chrome and Edge on PC | since May 2023 |
| Chrome on Android | since version 121; Android 12 and newer, Qualcomm and ARM graphics chips |
| Safari and all browsers on iPhone | since iOS 26, September 2025 |
| Firefox on Windows | since version 141, July 2025 |
| Firefox on Android | only behind a flag |

On the author's PC (RTX 3080, Chrome or Edge) WebGPU works. Where it is absent, three.js falls back to WebGL 2 by itself: the picture is simpler, the game works.

What "beautiful" is made of in a space scene, and where it is available:

| Technique | Web | Engine |
|---|---|---|
| Brightness wider than the screen (HDR inside the frame), bloom, tone mapping | yes | yes |
| Anti-aliasing | yes | yes |
| Volumetric nebulae | yes: with a ray-marching shader | yes, often as a ready-made node |
| Hundreds of thousands and millions of particles | yes: computed on the graphics card in WebGPU | yes |
| Depth of field, lens flares, grain, motion blur | yes | yes, as a ready-made set |
| Smooth camera, response to actions | this is code, it does not depend on the platform | the same |
| Text, windows, links in text, input from a phone keyboard | a strong side of the web | weaker: the engine's own interface tools |
| Ray tracing, global illumination | no hardware ray tracing | yes |
| HDR output to the monitor | partial | yes |
| Scenes with gigabytes of textures | limited by the tab's memory | yes |

The last three rows are where an engine is really ahead. The sky of the atlas does not need them: it has no surfaces that need lighting and no heavy textures.

## Where the web is weaker in practice

- **Pauses on the first showing of an effect:** a shader is compiled at the moment of first use. The cure is compiling in advance, on the loading screen.
- **Peak speed is lower than that of a native application.** For the atlas scene the margin is large; for the phone — keep an eye on it.
- **A phone heats up and drops its speed.** The same is true of an application on an engine.
- **No newest graphics-card features** (ray tracing, DLSS upscaling).
- **Different browsers — different behaviour.** A fallback path through WebGL 2 and two quality tiers are needed.

## Options

| | Option | Ceiling of the picture for the sky | Phone | Text and windows | How the assistant writes and checks |
|---|---|---|---|---|---|
| A | Web on a modern stack | High | Works as now | The best possible | Opens the page itself, looks and measures; the cycle is seconds |
| B | Web in an application shell (its own window, icon, full screen) | The same as A | As in A, the shell only on PC | As in A | As in A |
| C | Godot 4 | High; ready-made volumetric fog and bloom | A separate build for Android; for iPhone a Mac is needed. With C# there is no export to the web, and Godot's web export is WebGL 2 only | Medium | Scenes are text files, launch from the command line; checking by screenshots |
| D | Unity 6 | High | A separate build; there is a web export, WebGPU in it is still experimental | Medium | Scenes are assembled in the editor with the mouse; inconvenient for the assistant. An account and a licence |
| E | Unreal Engine 5 | The highest, for photorealism | A separate build; no export to the web | Medium | C++ and an editor; for one developer and this scene — excessive |

## What an engine will cost

1. **The phone.** The author's decision: the application is opened from a phone over the home network. On the web that is an address in the browser. On an engine — a separate build for Android, installation on the phone and a second platform to check; for iPhone also a Mac and a developer account. Or giving up the phone.
2. **Text.** Half of the atlas is text: the answer, the card, the links in it, names, the question field. Fonts, line breaks, selection, the phone keyboard work by themselves in a browser. In an engine all of this is assembled from its interface tools, and the result is usually worse.
3. **The speed of work.** All the code is written by the assistant. A web page it opens itself in the built-in browser, reads the errors, measures frames and makes fixes. An engine window it sees only through screenshots and controls more slowly. More checks per hour — a better picture in the same time.
4. **Rewriting.** The camera, movement, ways, fog and trail already work on the web (88 KB of probe 017 code). On an engine this is written anew.
5. **Showcase.** Anyone can open a link in a browser; an application has to be downloaded and run.

## What actually holds the picture back

- **An old library and few techniques.** r128 against r187; of post-processing — a single bloom.
- **Little time invested.** Hours went into graphics: the probes were about how the game works, not about the picture.
- **No artist.** The assistant writes the shaders, but beauty is better judged by the author by eye. An engine does not change this: ready-made packs from its store help realism; an abstract cosmos — little.

None of the three causes is in the platform.

## Proposal

1. **The client stays on the web** — option A. This is the assistant's choice on the author's instruction (§64), the author can cancel it; the stack is in [ADR 0006](../adr/0006-frontend-stack.en.md).
2. **Probe 021 — the ceiling of the picture on the web.** One sky scene on a modern stack: HDR and bloom, a volumetric nebula, hundreds of thousands of background stars, depth of field, a soft camera. On the author's PC and phone, with frames measured. The author looks and says: it measures up or it does not.
3. **If it does not measure up and the cause is the platform** — a client on Godot (option C) on top of the same service. The client is thin: it only draws and calls `/api`, so replacing the client touches neither the database nor the service.
4. **If an application is wanted rather than a tab** — the shell (option B): about a day of work, the picture is the same.

This question does not get in the way of spec 001: it is about the data model and the skeleton of the service.

## Addition of 8 December: models (§67)

After the analysis the author said: the stack is approved with high-quality 3D graphics in view — "both the models themselves and overall". The analysis above was written about a sky without models, so the conclusion "the sky needs no lighting and no textures" is no longer complete.

- **What changes.** With models come materials, lighting and a source of the models themselves. The web can do this (glTF 2.0, physically based materials, lighting from an HDR environment); an engine is stronger in global illumination, an editor and a store of ready-made models.
- **What does not change.** The cost of an engine — the phone, text, the speed of work — is the same.
- **Where the real cost is.** In the models themselves: there is no artist, and there are two million knowledge items. First it has to be decided what exactly has to be a model.
- **Probe 021** now shows not only the sky but also a model: one procedural (a star or a planet) and one loaded, with materials and lighting.

The proposal is the same: the web, probe 021, the author judges by eye. The status of ADR 0006 has changed: it awaits the author's approval.

## What has not been verified

- **The author's phone.** The assistant does not know its model and browser; they determine whether the phone gets WebGPU or the fallback WebGL 2.
- **Versions and dates** are taken from third-party reviews of November 2026; the assistant did not check them against the official pages. About Unreal Engine — from the assistant's memory.
- **There is no measurement of our own.** The statement "the web will give the needed picture" is an estimate; probe 021 checks it.

## Sources

- [WebGPU Browser Support, November 2026](https://threejsresources.com/webgpu/browser-support); [caniuse: WebGPU](https://caniuse.com/webgpu); [gpuweb: Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- [Three.js r187 and the 2026 releases](https://www.utsubo.com/blog/threejs-2026-what-changed); [State of Three.js 2026](https://threejsresources.com/state-of-threejs)
- [Three.js vs Babylon.js, 2026](https://app.cinevva.com/guides/threejs-vs-babylonjs)
- [Godot: C# basics](https://docs.godotengine.org/en/stable/tutorials/scripting/c_sharp/c_sharp_basics.html); [Godot: exporting for the web](https://docs.godotengine.org/en/latest/tutorials/export/exporting_for_web.html)
- [Unity 6.6: WebGPU limitations](https://docs.unity3d.com/Manual/WebGPU-limitations.html)
- [Kitware: a practitioner's perspective on WebGPU](https://www.kitware.com/what-it-takes-to-support-cross-platform-graphics-today-a-practitioners-perspective-on-webgpu/)
