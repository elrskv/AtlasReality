// Vite plugin for the dev server only (never in a build): the page collects the three.js renderers and
// scenes it creates, so a check in the browser can read `renderer.info` (task T33); with `?pump` it draws
// frames from a timer, for the hidden pane of the app's browser. The product code exposes nothing.

import type { Plugin } from 'vite';

/**
 * three.js announces each renderer and scene it creates to `__THREE_DEVTOOLS__` when that exists; the page
 * keeps them in `__observed`. A real three.js devtools extension, if present, is left alone.
 */
const OBSERVE_THREE = `if (window.__THREE_DEVTOOLS__ === undefined) {
  window.__observed = [];
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', (event) => { window.__observed.push(event.detail); });
}
// ?pump: frames every 16 ms from a timer. A hidden pane of the app's browser gives no animation frames at all.
if (new URLSearchParams(location.search).has('pump')) {
  const channel = new MessageChannel();
  const waiting = new Map();
  let next = 0;
  channel.port1.onmessage = () => {
    const now = performance.now();
    const due = [...waiting.values()];
    waiting.clear();
    due.forEach((cb) => cb(now));
  };
  window.requestAnimationFrame = (cb) => {
    next += 1;
    waiting.set(next, cb);
    setTimeout(() => channel.port2.postMessage(0), 16);
    return next;
  };
  window.cancelAnimationFrame = (id) => { waiting.delete(id); };
}`;

export function observeThreePlugin(): Plugin {
  return {
    name: 'atlas-observe-three',
    apply: 'serve',
    transformIndexHtml: () => [{ tag: 'script', children: OBSERVE_THREE, injectTo: 'head-prepend' }],
  };
}
