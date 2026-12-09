// Where the stars of the author's sky stand. Provisional (step 2 of the plan): constellations on arcs in
// their own directions, other stars on a spiral around them. Step 3 replaces it with the placement of the
// game design (sections 6–7) — ways towards their family, depth by generality, no overlaps.

import type { KnowledgeId, LargeArea, LinkFamily, SkySnapshot, StarInfo } from './model';

export type Vec3 = readonly [number, number, number];

/** A camera pose: where it stands and what it looks at. */
export interface View {
  readonly eye: Vec3;
  readonly target: Vec3;
}

export interface PlacedStar {
  readonly id: KnowledgeId;
  readonly position: Vec3;
  readonly largeArea: LargeArea | null;
  readonly visited: boolean;
  readonly generality: number;
}

/** A thread between two stars: a way in the colour of its family, or a route when `family` is null. */
export interface Thread {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly family: LinkFamily | null;
}

export interface SkyLayout {
  readonly stars: readonly PlacedStar[];
  readonly threads: readonly Thread[];
}

/** Distance of the constellations from the centre of the sky, world units. */
const SKY_RADIUS = 420;
/** Distance between neighbouring steps of a route, world units. */
const STEP_SPACING = 70;
/** How far the arc of a route bends, world units at its middle. */
const ARC_BEND = 40;
/** Stars outside constellations: the spiral's radius range, world units. */
const LOOSE_RADIUS = { min: 220, max: 560 } as const;
/** How far the overview stands back, in radii of the sky; how high it lifts, in radii. */
const OVERVIEW_BACK = 2.1;
const OVERVIEW_LIFT = 0.35;
/** How far from a star the close view stands, world units. */
const NEAR_DISTANCE = 42;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** The golden ratio's fraction: steps by it fill 0–1 evenly, never repeating. */
const GOLDEN_FRACTION = (Math.sqrt(5) - 1) / 2;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** Point `i` of `n` spread evenly over the unit sphere (Fibonacci). */
function sphere(i: number, n: number): Vec3 {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const angle = i * GOLDEN_ANGLE;
  return [Math.cos(angle) * r, y, Math.sin(angle) * r];
}

/** Two unit vectors across `direction`, for laying out an arc facing it. */
function across(direction: Vec3): [Vec3, Vec3] {
  const up: Vec3 = Math.abs(direction[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const side: Vec3 = [
    up[1] * direction[2] - up[2] * direction[1],
    up[2] * direction[0] - up[0] * direction[2],
    up[0] * direction[1] - up[1] * direction[0],
  ];
  const length = Math.hypot(...side);
  const s = scale(side, 1 / length);
  const lift: Vec3 = [
    direction[1] * s[2] - direction[2] * s[1],
    direction[2] * s[0] - direction[0] * s[2],
    direction[0] * s[1] - direction[1] * s[0],
  ];
  return [s, lift];
}

function placeRoutes(sky: SkySnapshot, at: Map<KnowledgeId, Vec3>, threads: Thread[]): void {
  sky.constellations.forEach((constellation, c) => {
    const direction = sphere(c, Math.max(sky.constellations.length, 1));
    const [side, lift] = across(direction);
    const centre = scale(direction, SKY_RADIUS);
    const count = constellation.steps.length;
    let previous: Vec3 | null = null;
    constellation.steps.forEach((id, i) => {
      const t = count > 1 ? i / (count - 1) - 0.5 : 0;
      const along = scale(side, t * STEP_SPACING * (count - 1));
      const bend = scale(lift, ARC_BEND * (1 - 4 * t * t));
      const position = at.get(id) ?? add(add(centre, along), bend);
      at.set(id, position);
      if (previous !== null) threads.push({ from: previous, to: position, family: null });
      previous = position;
    });
  });
}

/** Place the author's sky: every star once, routes threaded in order. */
export function layoutSky(sky: SkySnapshot): SkyLayout {
  const at = new Map<KnowledgeId, Vec3>();
  const threads: Thread[] = [];
  placeRoutes(sky, at, threads);
  const loose = sky.stars.filter((star) => !at.has(star.id));
  loose.forEach((star, i) => {
    const radius = LOOSE_RADIUS.min + ((i * GOLDEN_FRACTION) % 1) * (LOOSE_RADIUS.max - LOOSE_RADIUS.min);
    at.set(star.id, scale(sphere(i, loose.length), radius));
  });
  const place = (star: StarInfo): PlacedStar => ({
    id: star.id,
    position: at.get(star.id) ?? [0, 0, 0],
    largeArea: star.largeArea,
    visited: star.visited,
    generality: star.generality,
  });
  return { stars: sky.stars.map(place), threads };
}

/** The whole sky from outside, a little from above. */
export function overview(layout: SkyLayout): View {
  const radius = layout.stars.reduce((top, s) => Math.max(top, Math.hypot(...s.position)), SKY_RADIUS);
  return { eye: [0, radius * OVERVIEW_LIFT, radius * OVERVIEW_BACK], target: [0, 0, 0] };
}

/** Close to one star, looking at it from the side of the centre. */
export function nearStar(star: PlacedStar): View {
  const distance = Math.hypot(...star.position) || 1;
  const towardsCentre = scale(star.position, -NEAR_DISTANCE / distance);
  return { eye: add(star.position, towardsCentre), target: star.position };
}

/** Where the camera starts: over the whole sky, or (`star`, for measuring) at the first burning star. */
export function startView(layout: SkyLayout, focus: 'sky' | 'star'): View {
  const star = layout.stars.find((s) => s.visited) ?? layout.stars[0];
  return focus === 'star' && star !== undefined ? nearStar(star) : overview(layout);
}
