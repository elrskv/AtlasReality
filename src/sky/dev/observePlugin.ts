// Vite plugin for the dev server only (never in a build): the page collects the three.js renderers and
// scenes it creates, so a check in the browser can read `renderer.info` and restart the frame loop of a
// hidden pane (tasks T33, T34) without the product code exposing anything.

import type { Plugin } from 'vite';

/**
 * three.js announces each renderer and scene it creates to `__THREE_DEVTOOLS__` when that exists; the page
 * keeps them in `__observed`. A real three.js devtools extension, if present, is left alone.
 */
const OBSERVE_THREE = `if (window.__THREE_DEVTOOLS__ === undefined) {
  window.__observed = [];
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', (event) => { window.__observed.push(event.detail); });
}`;

export function observeThreePlugin(): Plugin {
  return {
    name: 'atlas-observe-three',
    apply: 'serve',
    transformIndexHtml: () => [{ tag: 'script', children: OBSERVE_THREE, injectTo: 'head-prepend' }],
  };
}
