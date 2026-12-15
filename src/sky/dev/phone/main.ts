// Probe 029 (dev server only, never in a build): stars and ways on the phone. `/dev/phone/?stars=a|b|c|d`
// picks how the stars are drawn, `?ways=1|2|3` how a way is chosen by touch; `?dpr=3` draws for that pixel
// ratio on a PC; `?timer=1` lets `__cost` use the card's timestamps where it has them. See
// docs/probes/029-phone-stars-and-ways.ru.md.

import { Labels } from './labels';
import { Panel } from './panel';
import { Rig } from './rig';
import type { Variant } from './sky';
import { Ways, type Scheme } from './ways';

/** A touch that moves less than this (CSS pixels) and ends within `TAP_MS` is a tap, not a drag. */
const TAP_PIXELS = 10;
const TAP_MS = 500;

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing`);
  return found;
}

function variantOf(value: string | null): Variant {
  return value === 'b' || value === 'c' || value === 'd' ? value : 'a';
}

function schemeOf(value: string | null): Scheme | null {
  return value === '1' ? 1 : value === '2' ? 2 : value === '3' ? 3 : null;
}

/** Drag turns the camera; a short touch with little movement is a tap. */
function bindPointer(canvas: HTMLCanvasElement, rig: Rig, onTap: (x: number, y: number) => void): void {
  const press = { id: -1, x: 0, y: 0, at: 0, moved: 0 };
  canvas.addEventListener('pointerdown', (event) => {
    press.id = event.pointerId;
    Object.assign(press, { x: event.clientX, y: event.clientY, at: event.timeStamp, moved: 0 });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== press.id) return;
    rig.orbit.drag(event.clientX - press.x, event.clientY - press.y);
    press.moved += Math.hypot(event.clientX - press.x, event.clientY - press.y);
    press.x = event.clientX;
    press.y = event.clientY;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== press.id) return;
    press.id = -1;
    if (press.moved < TAP_PIXELS && event.timeStamp - press.at < TAP_MS) onTap(event.clientX, event.clientY);
  });
}

/** Links that switch one parameter and keep the others. */
function nav(host: HTMLElement, onReset: () => void): void {
  const row = (name: string, values: readonly string[]): HTMLElement => {
    const line = document.createElement('div');
    line.append(`${name}: `);
    for (const value of values) {
      const link = document.createElement('a');
      const next = new URLSearchParams(window.location.search);
      if (value === '-') next.delete(name);
      else next.set(name, value);
      link.href = `?${next.toString()}`;
      link.textContent = value;
      line.append(link, ' ');
    }
    return line;
  };
  const reset = document.createElement('button');
  reset.textContent = 'reset';
  reset.addEventListener('click', onReset);
  host.append(row('stars', ['a', 'b', 'c', 'd']), row('ways', ['-', '1', '2', '3']), reset);
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const canvas = element('sky', HTMLCanvasElement);
  const panelHost = element('panel', HTMLDivElement);
  const dpr = Number(query.get('dpr')) || window.devicePixelRatio;
  const rig = await Rig.create(canvas, {
    variant: variantOf(query.get('stars')),
    dpr,
    timer: query.get('timer') === '1',
  });
  const labels = new Labels(element('labels', HTMLDivElement));
  const scheme = schemeOf(query.get('ways'));
  const ways = scheme === null ? null : new Ways(rig, labels, scheme, element('ui', HTMLDivElement));
  const panel = new Panel(panelHost, rig, scheme ?? 0);
  nav(panelHost, () => {
    ways?.reset();
  });
  bindPointer(canvas, rig, (x, y) => {
    ways?.tap(x, y);
  });
  rig.afterFrame = () => {
    labels.update(rig.orbit.camera, rig.viewport.width, rig.viewport.height);
    panel.tick(performance.now());
  };
  rig.start();
}

main().catch((error: unknown) => {
  document.body.append(`The probe page did not start: ${String(error)}`);
  console.error(error);
});
