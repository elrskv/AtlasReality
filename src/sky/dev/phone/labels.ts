// Probe 029: names of the stars as plain DOM text over the canvas, placed by projecting the star's centre
// through the page's camera. Cheap and enough for the probe; the product's labels are its own matter.

import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { KnowledgeId } from '../../src/game/model';
import type { Vec3 } from '../../src/game/vec';
import { CURRENT, starOf, STARS } from './scene';

export interface Point {
  x: number;
  y: number;
}

/** Where `at` lands on a screen of `width` by `height` CSS pixels; null behind the eye. */
export function screenPoint(
  camera: PerspectiveCamera,
  at: Vec3,
  width: number,
  height: number,
): Point | null {
  const p = new Vector3(...at).project(camera);
  if (p.z >= 1) return null;
  return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
}

/** Just past the near plane, as a share of it: the way is cut where it stops being drawn. */
const CUT_PAST_NEAR = 1.001;

/**
 * Where the way from `from` to `to` ends on screen, for hit-testing: at `to`, or — when `to` is behind the eye
 * while the way still shows — where the way crosses a plane just in front of the eye (GPT check, 16.12).
 * Null when `from` is behind the eye too.
 */
export function wayEnd(
  camera: PerspectiveCamera,
  from: Vec3,
  to: Vec3,
  width: number,
  height: number,
): Point | null {
  const depth = (at: Vec3): number => -new Vector3(...at).applyMatrix4(camera.matrixWorldInverse).z;
  const cutDepth = camera.near * CUT_PAST_NEAR;
  const near = depth(from);
  const far = depth(to);
  if (far >= cutDepth) return screenPoint(camera, to, width, height);
  if (near < cutDepth) return null;
  const t = (near - cutDepth) / (near - far);
  const cut: Vec3 = [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ];
  return screenPoint(camera, cut, width, height);
}

/** A label stands this far right of and above its point, CSS pixels. */
const LABEL_OFFSET = { x: 12, y: 8 };

/**
 * Where a label of `size` goes for its point: right of it, or left of it when it would run off the right
 * edge; kept inside the screen (GPT check, 16.12: long names were cut at the edge).
 */
export function labelPlace(
  point: Point,
  size: { width: number; height: number },
  screen: { width: number; height: number },
): Point {
  const right = point.x + LABEL_OFFSET.x;
  const x = right + size.width <= screen.width ? right : point.x - LABEL_OFFSET.x - size.width;
  return {
    x: Math.min(Math.max(x, 0), Math.max(screen.width - size.width, 0)),
    y: Math.min(Math.max(point.y - LABEL_OFFSET.y, 0), Math.max(screen.height - size.height, 0)),
  };
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The last point of the segment from `a` to `b` inside `box` (Liang–Barsky), or null when the segment
 * misses it: where a way leaves the screen, along the way itself.
 */
export function lastInside(a: Point, b: Point, box: Box): Point | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;
  const edges: readonly [number, number][] = [
    [-dx, a.x - box.x0],
    [dx, box.x1 - a.x],
    [-dy, a.y - box.y0],
    [dy, box.y1 - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t);
    else leave = Math.min(leave, t);
  }
  return enter > leave ? null : { x: a.x + dx * leave, y: a.y + dy * leave };
}

/**
 * Where the name of the chosen way's star goes: at the star when it is on the screen; otherwise — the star
 * off the screen or behind the eye — where the way from the current star leaves the room for labels, so a
 * chosen way is always named next to its line (GPT check, 16.12).
 */
export function hotWayPoint(
  camera: PerspectiveCamera,
  at: Vec3,
  width: number,
  height: number,
): Point | null {
  const room: Box = { x0: 0, y0: 0, x1: width, y1: height };
  const star = screenPoint(camera, at, width, height);
  if (star !== null && lastInside(star, star, room) !== null) return star;
  const from = starOf(CURRENT);
  if (from === undefined) return null;
  const origin = screenPoint(camera, from.position, width, height);
  const end = wayEnd(camera, from.position, at, width, height);
  return origin === null || end === null ? null : lastInside(origin, end, room);
}

export class Labels {
  private readonly nodes = new Map<KnowledgeId, HTMLElement>();
  private shown: ReadonlySet<KnowledgeId> | 'all' = 'all';
  private hot: KnowledgeId | null = null;

  constructor(private readonly host: HTMLElement) {
    for (const star of STARS) {
      const node = document.createElement('div');
      node.textContent = star.name;
      this.host.append(node);
      this.nodes.set(star.id, node);
    }
  }

  /** Name these stars only, or `all`. */
  show(ids: ReadonlySet<KnowledgeId> | 'all'): void {
    this.shown = ids;
  }

  /** The star whose name is drawn bright, or none. */
  highlight(id: KnowledgeId | null): void {
    this.hot = id;
  }

  /** Move every shown label to its star; call once a frame. */
  update(camera: PerspectiveCamera, width: number, height: number): void {
    for (const star of STARS) {
      const node = this.nodes.get(star.id);
      if (node === undefined) continue;
      const point =
        star.id === this.hot
          ? hotWayPoint(camera, star.position, width, height)
          : screenPoint(camera, star.position, width, height);
      const visible =
        point !== null && (this.shown === 'all' || this.shown.has(star.id) || star.id === this.hot);
      node.style.display = visible ? 'block' : 'none';
      node.classList.toggle('hot', star.id === this.hot);
      if (!visible) continue;
      const at =
        star.id === this.hot
          ? labelPlace(point, { width: node.offsetWidth, height: node.offsetHeight }, { width, height })
          : { x: point.x + LABEL_OFFSET.x, y: point.y - LABEL_OFFSET.y };
      node.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px)`;
    }
  }
}
