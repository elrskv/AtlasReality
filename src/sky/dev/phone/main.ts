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

/** Pixels of the wheel per e-fold of distance. */
const WHEEL_PIXELS = 400;
/** Pixels in a line of the wheel, when the browser counts the wheel in lines (as `canvasInput.ts`). */
const WHEEL_LINE_PIXELS = 16;

/**
 * One finger turns the camera, two fingers pinch it nearer or farther, the wheel too; a short touch with
 * little movement and no second finger is a tap.
 */
function bindPointer(canvas: HTMLCanvasElement, rig: Rig, onTap: (x: number, y: number) => void): void {
  const points = new Map<number, { x: number; y: number }>();
  const press = { at: 0, moved: 0, pinched: false };
  const span = (): number => {
    const [a, b] = [...points.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (event) => {
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 1) Object.assign(press, { at: event.timeStamp, moved: 0, pinched: false });
    else press.pinched = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const point = points.get(event.pointerId);
    if (point === undefined) return;
    const before = span();
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    point.x = event.clientX;
    point.y = event.clientY;
    if (points.size === 1) {
      rig.orbit.drag(dx, dy);
      press.moved += Math.hypot(dx, dy);
      return;
    }
    const after = span();
    if (before > 0 && after > 0) rig.orbit.zoom(before / after);
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!points.delete(event.pointerId) || points.size > 0 || press.pinched) return;
    if (press.moved < TAP_PIXELS && event.timeStamp - press.at < TAP_MS) onTap(event.clientX, event.clientY);
  });
  canvas.addEventListener('pointercancel', (event) => {
    points.delete(event.pointerId);
  });
  bindWheel(canvas, rig);
}

/** The wheel goes nearer or farther; Safari's own pinch (gesture events) would zoom the page instead. */
function bindWheel(canvas: HTMLCanvasElement, rig: Rig): void {
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      // Firefox counts the wheel in lines, some devices in pages: both become pixels first.
      const scale =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? WHEEL_LINE_PIXELS
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? canvas.clientHeight
            : 1;
      rig.orbit.zoom(Math.exp((event.deltaY * scale) / WHEEL_PIXELS));
    },
    { passive: false },
  );
  document.addEventListener('gesturestart', (event) => {
    event.preventDefault();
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
