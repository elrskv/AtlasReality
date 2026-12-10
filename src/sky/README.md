# The sky

The 3D client of Atlas of Knowledge: TypeScript, three.js through WebGPU (WebGL 2 as the fallback), TSL shaders, Preact windows, Vite. What it does is spec F001 (`docs/specs/frontend/F001-sky.ru.md`); how the code is laid out is the frontend standard (`docs/code-design/frontend.en.md`); why this stack is ADR 0006.

## Run

Node.js 26 is needed (`C:\Program Files\nodejs`). Install once: `npm install` in this folder.

| How                          | Command                                               | Port        | `/api` goes to                                                                             |
| ---------------------------- | ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Made-up universe, no service | `npm run dev:stub` (launch configuration `sky-stub`)  | 5173        | the stub in `dev/`, nothing leaves the page                                                |
| Against the service          | `npm run dev` (launch configuration `sky`, port 5174) | 5173 / 5174 | `http://127.0.0.1:5091` — the test instance over the copy `atlas_test`, which cannot write |
| Against another instance     | `ATLAS_API=http://127.0.0.1:5092 npm run dev`         | —           | the address in `ATLAS_API`                                                                 |

- The working service (5090) is reached only by naming it in `ATLAS_API`. Checks never use it (constitution, article 25).
- `?dry` on the page asks every writing call with `dry=true`: the service rolls it back.
- `?meter` (or `?debug`) shows the meter panel. The sky draws on WebGPU only (ADR 0006, addendum 1); `?tier=simple` (WebGL 2) works on the dev server only, until WebGPU is checked on the author's phone.
- The stub keeps the trail until the dev server restarts. The dev server (both modes, never a build) collects three.js renderers and scenes in `window.__observed`, so a browser check can read `renderer.info`; with `?pump` frames come from a timer, for the hidden browser pane of the Claude app, which gives no animation frames.

## Check

`npm run check` — types, lint (strict, with types), formatting, tests with coverage (the `game` layer at least 80% of lines), build. A task is done only when it is clean.

`npm run api` regenerates `src/api/types.gen.ts` from the service's OpenAPI document (`../Atlas.Api/openapi/v1.json`). Run it whenever the backend changes that document.

## Layers

`game` is pure state and rules; `ui` reads signals and calls actions; `api` is the only place that knows addresses and browser storage; `engine` owns three.js and every GPU object. The lint rules enforce the boundaries.
