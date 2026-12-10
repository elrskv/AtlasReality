// Probe 027: star names shown without hover (F001 1.2, clarification 25). HTML text just below each star,
// placed in priority order so that none covers another: the current star's, the hovered way's, the route's, then
// the ways nearest the current star on the screen. A label is kept at least half a second unless a label of
// higher priority needs its place or its star leaves the screen; labels fade over 0.2 s (CSS).

import { Vector3, type Group, type PerspectiveCamera } from 'three/webgpu';
import type { Cluster } from './data';

const PADDING = 2;
const MIN_HOLD = 0.5;
const GAP = 3;

export interface LabelStyle {
  /** Font size of a label, px, and how many ways may be named at once. */
  readonly size: number;
  readonly maxWays: number;
}

interface Label {
  readonly element: HTMLElement;
  readonly role: 'current' | 'route' | 'way';
  readonly wayIndex: number;
  readonly local: Vector3;
  readonly radius: number;
  readonly width: number;
  readonly height: number;
  shown: boolean;
  since: number;
}

interface Placed {
  readonly label: Label;
  readonly x: number;
  readonly y: number;
  readonly onScreen: boolean;
  /** Distance on the screen to the current star, px; and the y of the star's centre. */
  readonly near: number;
  readonly centre: number;
}

interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const overlap = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export class ClusterLabels {
  private readonly labels: Label[];
  private readonly scratch = new Vector3();

  constructor(
    box: HTMLElement,
    private readonly group: Group,
    cluster: Cluster,
    private readonly style: LabelStyle,
  ) {
    const make = (
      name: string,
      role: Label['role'],
      wayIndex: number,
      at: readonly number[],
      radius: number,
    ): Label => {
      const element = Object.assign(document.createElement('div'), { textContent: name });
      element.style.fontSize = `${String(role === 'current' ? style.size + 2 : style.size)}px`;
      if (role === 'current') element.style.fontWeight = '700';
      box.append(element);
      const { width, height } = element.getBoundingClientRect();
      return {
        element,
        role,
        wayIndex,
        local: new Vector3(at[0], at[1], at[2]),
        radius,
        width,
        height,
        shown: false,
        since: 0,
      };
    };
    this.labels = [
      make(cluster.current.name, 'current', -1, cluster.current.position, cluster.current.radius),
      ...cluster.route
        .filter((s) => s !== cluster.current)
        .map((s) => make(s.name, 'route', -1, s.position, s.radius)),
      ...cluster.ways.map((s, i) => make(s.name, 'way', i, s.position, s.radius)),
    ];
  }

  /** Where each label's star is on the screen, for hover picking too. */
  private project(camera: PerspectiveCamera, width: number, height: number): Placed[] {
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const spots = this.labels.map((label) => {
      const world = this.group.localToWorld(this.scratch.copy(label.local));
      const distance = camera.position.distanceTo(world);
      const ndc = world.project(camera);
      const x = ((ndc.x + 1) / 2) * width;
      const y = ((1 - ndc.y) / 2) * height;
      const pixels = height / (2 * distance * tan);
      return {
        label,
        x,
        y: y + label.radius * pixels + GAP,
        onScreen: Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1,
        near: 0,
        centre: y,
      };
    });
    const first = spots[0];
    if (first === undefined) return [];
    return spots.map((s) => ({ ...s, near: Math.hypot(s.x - first.x, s.centre - first.centre) }));
  }

  /** `hovered` is the way's number, or -1. `now` is in seconds. */
  update(now: number, camera: PerspectiveCamera, width: number, height: number, hovered: number): void {
    const spots = this.project(camera, width, height);
    const rank = (p: Placed): number =>
      p.label.role === 'current'
        ? -3
        : p.label.wayIndex === hovered
          ? -2
          : p.label.role === 'route'
            ? -1
            : p.near;
    const order = [...spots].sort((a, b) => rank(a) - rank(b));
    const taken: Rect[] = [];
    let ways = 0;
    for (const spot of order) {
      const { label } = spot;
      const rect: Rect = {
        x0: spot.x - label.width / 2 - PADDING,
        x1: spot.x + label.width / 2 + PADDING,
        y0: spot.y - PADDING,
        y1: spot.y + label.height + PADDING,
      };
      const held = label.shown && now - label.since < MIN_HOLD;
      const isHovered = label.role === 'way' && label.wayIndex === hovered;
      const capped = label.role === 'way' && !isHovered && !held && ways >= this.style.maxWays;
      const place =
        label.role === 'current' || (spot.onScreen && !capped && !taken.some((t) => overlap(t, rect)));
      if (place) {
        taken.push(rect);
        if (label.role === 'way' && !isHovered) ways++;
        this.show(label, spot, now, isHovered);
      } else {
        this.hide(label);
      }
    }
  }

  private show(label: Label, spot: Placed, now: number, hot: boolean): void {
    if (!label.shown) {
      label.shown = true;
      label.since = now;
      label.element.style.opacity = '1';
    }
    label.element.classList.toggle('hot', hot);
    label.element.style.transform = `translate(${String(Math.round(spot.x - label.width / 2))}px, ${String(Math.round(spot.y))}px)`;
  }

  private hide(label: Label): void {
    if (!label.shown) return;
    label.shown = false;
    label.element.style.opacity = '0';
  }

  /** The way nearest to the screen point `(x, y)` within `reach` pixels, or -1. */
  nearestWay(
    camera: PerspectiveCamera,
    width: number,
    height: number,
    x: number,
    y: number,
    reach: number,
  ): number {
    let best = -1;
    let bestDistance = reach;
    for (const s of this.project(camera, width, height)) {
      if (s.label.role !== 'way') continue;
      const d = Math.hypot(s.x - x, s.centre - y);
      if (d < bestDistance) {
        bestDistance = d;
        best = s.label.wayIndex;
      }
    }
    return best;
  }
}
