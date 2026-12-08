# ADR 0006 — The client stays on the web; the stack of the sky

- **Status:** chosen by the assistant on the author's instruction; the author can cancel it. The picture is confirmed or refuted by probe 021
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §64): "choose the stack for the front end yourself"; the atlas is a three-dimensional game (§44); the application is opened from a phone over the home network (the author's decision)
- **Russian version:** [`0006-frontend-stack.ru.md`](0006-frontend-stack.ru.md)

## Context

The sky of probe 017 is one 88 KB HTML file, three.js r128 from an external address, no build. For the author the picture is not good enough for the product, and the author is thinking about a desktop application on an engine (§64). The analysis is [`../analysis/web-3d-or-desktop-engine.en.md`](../analysis/web-3d-or-desktop-engine.en.md): the picture is held back by the prototype, not by the web; an engine costs the phone, text and the speed of work.

## Decision

The assistant's choice; the author can cancel it.

- **The client is a web page** served by the service. The phone stays.
- **TypeScript**, strict mode.
- **three.js of the current version**, rendering through WebGPU with an automatic fallback to WebGL 2. Shaders are written in TSL, the node language of three.js: one shader works in both modes.
- **The build is Vite.** All libraries are in the build, there are no external addresses: the sky works without the internet.
- **Windows and text are ordinary markup (DOM) on top of the canvas**, on Preact with signals. Text is drawn by the browser, not by the graphics card.
- **The client is thin:** it only draws and calls `/api`. There is no data in it.

## Why this way

- **three.js, not Babylon.js.** The sky is already written on three.js: the camera, movement and ways are carried over, not written anew. Babylon.js is richer in ready-made things (volumetric light, a material editor), and it is the fallback choice if shaders on three.js turn out to be too expensive.
- **Preact with signals, not React.** The interface is thin — the question field, the answer window, the card, the trail. State comes from the game loop dozens of times a second; signals update one label without re-rendering the tree. The API is the same as React's.
- **No ready-made web engines with an editor** (PlayCanvas): the scene is assembled by code and by data from the database; a scene editor is not needed.

## What was turned down

- **A desktop application on Godot, Unity or Unreal** — see the analysis. The question is returned to after probe 021.
- **React Three Fiber.** Convenient for pages with 3D; to a game with its own loop and its own shaders it adds a layer between the code and the frame.
- **One file without a build, as in the probe.** It does not scale beyond a prototype and keeps the library at an external address.

## Consequences

- **The build needs Node.js** on the development PC. The service does not need it at run time: the service serves ready-made files.
- Two quality tiers: full (WebGPU) and simple (WebGL 2). The tier is chosen automatically.
- The code rules are in [`../code-design/frontend.en.md`](../code-design/frontend.en.md).

## When to revisit

- Probe 021 has shown that the picture does not satisfy the author and the cause is the platform, not the techniques — a client on Godot on top of the same `/api`.
- The phone is no longer needed — then an engine has one cost fewer.
