---
name: frontend
description: Rules for the client of Atlas of Knowledge - the 3D sky, a game in the browser (TypeScript, three.js with WebGPU, Vite, Preact overlays). Use before writing, changing, reviewing or visually checking the sky, its shaders, camera, input, overlays or the API client, and when planning the client part of a spec or a graphics probe.
paths: "src/sky/**, prototype/service/Atlas.Service/wwwroot/**, prototype/design/**"
---

# The sky of Atlas of Knowledge

The atlas is a 3D game, not a web page (the author's words, discussion 2, section 44). Design it as a game: frame loop, camera, input, feedback, fog and discovery. Page-design skills and patterns (cards, grids, landing-page aesthetics) do not apply here; do not load or propose them for this work.

Read before working:

1. `docs/code-design/frontend.ru.md` - the code standard of the client.
2. `docs/adr/0006-frontend-stack.ru.md` - the stack and why the client stays on the web.
3. `docs/concept/design-01-game-design.ru.md` - how the game works and looks, with the author's decisions (sections 45-47, 59, 61).
4. `docs/analysis/web-3d-or-desktop-engine.ru.md` - what the web can and cannot do; the question "web or engine" is reopened only after the graphics probe.

## What the author has decided

- The design of probe 015 (version 3) is accepted for version 1: the "Cosmos" style, the card as a modal window on double click or long press, going back, links revealed gradually, link names only on hover, the current star's name always visible, a custom cursor.
- The sky shows the areas of knowledge. Moving with the mouse: the right button with movement pans the sky.
- The application must open from the phone over the home network.
- The current picture is enough for a prototype and not for the product (section 64). Raising it is the job of a graphics probe, judged by the author's eyes.

Everything else in the game design document is a hypothesis.

## Invariants

- The front is written from scratch with an emphasis on code quality; probes are referenced for their picture (screenshots), never for their code (the author's words, section 81). The quality rules are in section 4 of `docs/code-design/frontend.ru.md`: layer boundaries checked by the linter, `npm run check` clean, coverage of `game`, `dispose()` for GPU objects, review after each plan step.

- The client is thin: it draws and calls `/api`. No data is baked into it.
- `game` (state, camera, input) does not know three.js; `engine` draws the state; `ui` overlays read state through signals. Text is drawn by the browser over the canvas, never on the canvas.
- Nothing is allocated inside the frame loop. Many equal objects are instanced. Shaders are compiled ahead, on the loading screen.
- Two quality tiers, chosen automatically: full (WebGPU) and simple (WebGL 2). The game works on both.
- All libraries and fonts are in the bundle: no external URLs.

## Checking your work

- Check the sky yourself in the built-in browser, **only on an instance that cannot write**: `service-test` (port 5081), `service-next` (port 5083) or the page with `?dry`. Never click the working sky (`/` without `?dry`) while checking: on 8 December a visit was written that way by mistake.
- Look at console errors, measure frames per second, check both quality tiers and the phone width.
- Do not call the picture beautiful yourself. Show the author a screenshot; beauty is the author's call.
- three.js moves fast (the WebGPU renderer and TSL changed a lot between releases). Look up the current API instead of writing from memory.
