// Probe 030 (dev server only, never in a build): how the constellation of an answer builds. `/dev/build/?v=a|b|c|d`
// picks the build, `&lights=now|calm` the running lights of the route, `&tier=simple` the WebGL 2 tier (the
// iPhone's over http; the PC draws `full` on WebGPU), `&dpr=3` draws for that pixel ratio, `&timer=1` asks the
// card for timestamps. A tap or a key skips the build to its end; `r` or «Ещё раз» plays it again. The scene is
// fixed and calls no service. See docs/probes/030-constellation-build.ru.md.

import { BUILDS, type Variant } from './builds';
import { Director } from './director';
import { Panel } from './panel';
import { Rig } from './rig';
import { Ui } from './ui';
import { chooseTier } from '../../src/game/quality';

/** The aspect the first frames are made for before the screen is measured. */
const FALLBACK_ASPECT = 1.6;

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing`);
  return found;
}

function variantOf(value: string | null): Variant {
  return value === 'b' || value === 'c' || value === 'd' ? value : 'a';
}

/** A tap or any key skips a running build to its end; `r` plays a finished one again. */
function bindInput(canvas: HTMLCanvasElement, director: Director, restart: () => void): void {
  canvas.addEventListener('pointerdown', () => {
    director.skip();
  });
  window.addEventListener('keydown', (event) => {
    if (director.running) director.skip();
    else if (event.key.toLowerCase() === 'r') restart();
  });
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const canvas = element('sky', HTMLCanvasElement);
  const variant = variantOf(query.get('v'));
  const lights = query.get('lights') === 'calm' ? 'calm' : 'now';
  const choice = chooseTier({ secureContext: window.isSecureContext, requested: query.get('tier') });
  const director = new Director(BUILDS[variant]);
  const aspect = canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : FALLBACK_ASPECT;
  const dpr = Number(query.get('dpr')) || window.devicePixelRatio;
  const options = { tier: choice.tier, dpr, timer: query.get('timer') === '1', calm: lights === 'calm' };
  const rig = await Rig.create(canvas, options, director.end(aspect));
  const ui = new Ui(element('ui', HTMLDivElement), element('labels', HTMLDivElement), () => {
    restart();
  });
  const frameAt = (seconds: number): void => {
    const frame = director.update(seconds, rig.orbit.camera.aspect);
    rig.sky.draw(frame, director.run);
    rig.orbit.goTo(frame.camera);
    ui.sync(frame.done);
    ui.labels(rig.orbit.camera, rig.viewport.width, rig.viewport.height, frame);
  };
  /** Begin again, the camera already where the build starts. */
  function restart(): void {
    director.restart();
    frameAt(0);
    rig.orbit.update(100);
  }
  const panel = new Panel(element('panel', HTMLDivElement), rig, director, variant, lights, restart);
  rig.onFrame = frameAt;
  rig.afterFrame = () => {
    panel.tick(performance.now());
  };
  bindInput(canvas, director, restart);
  // For looking at one moment of the build, also where the pane draws no frames of its own.
  Object.assign(window, {
    __seek: (seconds: number | null) => {
      director.seek(seconds);
      rig.step(0);
      rig.orbit.update(100);
    },
  });
  restart();
  rig.start();
}

main().catch((error: unknown) => {
  document.body.append(`The probe page did not start: ${String(error)}`);
  console.error(error);
});
