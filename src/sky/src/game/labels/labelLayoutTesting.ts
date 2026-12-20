// Shared ground for the tests of `LabelLayout`: a camera that goes round a star, a fixed random sky, boxes.
// Only tests import this module.

import { LabelLayout, LabelState } from './labelLayout';
import type { Projector, ScreenPoint } from './labels';
import { LABEL_RULES, LabelKind, type LabelCandidate, type LabelRules } from './starLabels';
import type { Vec3 } from '../core/vec';

export const WIDTH = 1280;
export const HEIGHT = 720;
export const MARGIN = 4;
export const FRAME = 1 / 60;
const FOCAL = 600;
const CLOSE_UP = 40;

function unit(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** A camera standing `away` from the origin at `turn` radians round it, looking at it. */
export function orbit(turn: number, away = 260): Projector {
  const eye: Vec3 = [Math.sin(turn) * away, away * 0.25, Math.cos(turn) * away];
  const forward = unit([-eye[0], -eye[1], -eye[2]]);
  const right = unit([forward[2], 0, -forward[0]]);
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return {
    viewport: { width: WIDTH, height: HEIGHT },
    project(position: Vec3, into: ScreenPoint): boolean {
      const v: Vec3 = [position[0] - eye[0], position[1] - eye[1], position[2] - eye[2]];
      const depth = v[0] * forward[0] + v[1] * forward[1] + v[2] * forward[2];
      if (depth <= 1) return false;
      into.x = WIDTH / 2 + ((v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / depth) * FOCAL;
      into.y = HEIGHT / 2 - ((v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / depth) * FOCAL;
      into.depth = depth;
      into.scale = FOCAL / depth;
      const atOrigin = position[0] === 0 && position[1] === 0 && position[2] === 0;
      into.radius = atOrigin ? CLOSE_UP * into.scale : 0;
      return true;
    },
  };
}

export const candidate = (
  id: number,
  kind: LabelCandidate['kind'],
  position: Vec3,
  order = 0,
): LabelCandidate => ({ id, name: `star ${String(id)}`, position, kind, order });

/** Pseudo-random but fixed: the same sky every run. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** The current star at the origin, `routeSteps` route stars and `ways` ways on a shell around it. */
export function sky(ways: number, routeSteps = 4): LabelCandidate[] {
  const next = random(7);
  const around = (id: number, kind: LabelCandidate['kind'], order: number): LabelCandidate => {
    const turn = next() * Math.PI * 2;
    const lift = (next() - 0.5) * 2;
    const reach = 90 + next() * 90;
    const flat = Math.sqrt(1 - lift * lift);
    return candidate(
      id,
      kind,
      [Math.cos(turn) * flat * reach, lift * reach, Math.sin(turn) * flat * reach],
      order,
    );
  };
  const set = [candidate(1, LabelKind.Current, [0, 0, 0])];
  for (let i = 0; i < routeSteps; i++) set.push(around(2 + i, LabelKind.Route, i));
  for (let i = 0; i < ways; i++) set.push(around(100 + i, LabelKind.Way, 0));
  return set;
}

/** A layout of `set` with every label measured: 70 to 118 px wide, 18 high. */
export function layoutOf(set: readonly LabelCandidate[], rules: LabelRules = LABEL_RULES.full): LabelLayout {
  const layout = new LabelLayout(rules);
  layout.setCandidates(set);
  set.forEach((c, i) => {
    layout.setSize(i, 70 + ((c.id * 7) % 5) * 12, 18);
  });
  return layout;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const boxOf = (layout: LabelLayout, i: number): Box => ({
  left: layout.leftOf(i),
  top: layout.topOf(i),
  right: layout.leftOf(i) + layout.widthOf(i),
  bottom: layout.topOf(i) + layout.heightOf(i),
});

/** Whether the boxes are at least `gap` apart on one axis. */
export const apart = (a: Box, b: Box, gap: number): boolean =>
  a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top;

export function shownIndices(layout: LabelLayout): number[] {
  const shown: number[] = [];
  for (let i = 0; i < layout.count; i++) if (layout.stateOf(i) === LabelState.Shown) shown.push(i);
  return shown;
}
