// Where stars stand (task T14; game design, sections 6–7). The sky is a sphere: general knowledge lies
// near the core, particular knowledge near the surface. Each question's constellation is an arc in its
// own direction; a way from a star lies on the side of its family's compass; no star lands on another.
// The author will set the rule of placement later (decision of 30 November, probe 003); until then this
// rule is the assistant's, from the game design.

import type { KnowledgeId, LinkFamily, SkySnapshot, StarInfo, Way } from '../core/model';
import type { Batch, Star, StarThread } from '../sky/stars';
import { add, cross, distance, dot, normalize, scale, sub, UP, type Vec3 } from '../core/vec';

/** Depth: the most general knowledge stands this far from the centre, the most particular this far. */
const CORE_RADIUS = 160;
const SURFACE_RADIUS = 520;
/** Generality (articles linking in) at which a knowledge counts as the most general. */
const GENERALITY_FOR_CORE = 2_000;
/** Angle between neighbouring steps of a route, radians, and the bow of its arc at the middle. */
const STEP_ANGLE = 0.13;
const ARC_BOW = 0.06;
/** A way stands this far from its star, world units; ways of one family fan out by this angle. */
const WAY_DISTANCE = 70;
const FAN_DEGREES = 22;
/** Ways alternate a little in and out of the sphere, so the star's neighbourhood has depth. */
const WAY_DEPTH = 14;
/** No two stars stand closer than this, world units; this many tries to find room. */
export const MIN_GAP = 24;
const ROOM_TRIES = 64;
/**
 * Directions on the sky are fixed points picked by number, so a new question or a new visited star
 * does not move the others: a constellation takes one of these many by its question's number, any
 * other star one of those many by its knowledge's number.
 */
const ROUTE_DIRECTIONS = 89;
const STAR_DIRECTIONS = 997;
/**
 * Neighbouring numbers would take neighbouring points, all near one pole; stepping by about N/φ² (prime
 * to N) through the points scatters them over the whole sphere.
 */
const ROUTE_STRIDE = 34;
const STAR_STRIDE = 381;

/** The fixed direction of number `n` among `count` points, scattered by `stride`. */
const direction = (n: number, count: number, stride: number): Vec3 => sphere((n * stride) % count, count);
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const DEGREES = Math.PI / 180;

/** The compass (game design, section 6): where on the screen, around the star, each family lies. */
const FAMILY_ANGLE: Readonly<Record<LinkFamily, number>> = {
  explanation: 90,
  application: 30,
  kinship_dispute: -30,
  structure: -90,
  history: -150,
  cause: 150,
};
/** Ways from the fog have no family: they take the gaps between the families. */
const FOG_ANGLES = [60, 0, -60, -120, 180, 120] as const;

/** How far from the centre a knowledge of this generality stands. */
export function depthOf(generality: number): number {
  const share = Math.min(Math.log1p(Math.max(generality, 0)) / Math.log1p(GENERALITY_FOR_CORE), 1);
  return SURFACE_RADIUS - share * (SURFACE_RADIUS - CORE_RADIUS);
}

/** Point `i` of `n` spread evenly over the unit sphere (Fibonacci). */
function sphere(i: number, n: number): Vec3 {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(i * GOLDEN_ANGLE) * r, y, Math.sin(i * GOLDEN_ANGLE) * r];
}

/** Screen-like axes around a star seen from the centre: `right` and `up` across `outward`. */
export function compassAt(position: Vec3): {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly outward: Vec3;
} {
  const outward = normalize(position, [0, 0, 1]);
  const lifted = sub(UP, scale(outward, dot(UP, outward)));
  const up = normalize(lifted, [0, 0, 1]);
  return { right: cross(outward, up), up, outward };
}

/**
 * `wanted`, or the nearest free place around it: no closer than {@link MIN_GAP} to any of `taken`. In a
 * sky too crowded for that, the place tried that is farthest from its nearest neighbour.
 */
function room(wanted: Vec3, taken: readonly Vec3[]): Vec3 {
  const clearance = (p: Vec3): number =>
    taken.reduce((least, other) => Math.min(least, distance(p, other)), Infinity);
  let best = wanted;
  let bestClearance = clearance(wanted);
  const { right, up } = compassAt(wanted);
  for (let k = 1; k <= ROOM_TRIES && bestClearance < MIN_GAP; k++) {
    const reach = MIN_GAP * Math.sqrt(k);
    const turn = k * GOLDEN_ANGLE;
    const candidate = add(
      wanted,
      add(scale(right, Math.cos(turn) * reach), scale(up, Math.sin(turn) * reach)),
    );
    const free = clearance(candidate);
    if (free > bestClearance) {
      best = candidate;
      bestClearance = free;
    }
  }
  return best;
}

const toStar = (info: StarInfo, position: Vec3): Star => ({ ...info, position });

/** The author's sky (use case 3): every constellation as an arc, the other stars around them. */
export function skyBatch(sky: SkySnapshot): Batch {
  const info = new Map(sky.stars.map((s) => [s.id, s]));
  const at = new Map<KnowledgeId, Vec3>();
  const placed: Vec3[] = [];
  const place = (id: KnowledgeId, wanted: Vec3): void => {
    const position = room(wanted, placed);
    at.set(id, position);
    placed.push(position);
  };
  const threads: StarThread[] = [];
  for (const constellation of sky.constellations) {
    const towards = direction(constellation.questionId, ROUTE_DIRECTIONS, ROUTE_STRIDE);
    const { right, up } = compassAt(towards);
    const steps = constellation.steps;
    steps.forEach((id, i) => {
      if (i > 0) threads.push({ from: steps[i - 1] ?? id, to: id, family: null });
      if (at.has(id)) return;
      const t = steps.length > 1 ? i / (steps.length - 1) - 0.5 : 0;
      const across = add(
        scale(right, t * STEP_ANGLE * (steps.length - 1)),
        scale(up, ARC_BOW * (1 - 4 * t * t)),
      );
      const wanted = scale(normalize(add(towards, across)), depthOf(info.get(id)?.generality ?? 0));
      place(id, wanted);
    });
  }
  for (const s of sky.stars) {
    if (at.has(s.id)) continue;
    place(s.id, scale(direction(s.id, STAR_DIRECTIONS, STAR_STRIDE), depthOf(s.generality)));
  }
  const stars = sky.stars.flatMap((s) => {
    const position = at.get(s.id);
    return position === undefined ? [] : [toStar(s, position)];
  });
  return { stars, threads };
}

/** Where a way goes on the compass, degrees: its family's side, fanned when the side is shared. */
function wayAngles(ways: readonly Way[]): number[] {
  const used = new Map<string, number>();
  return ways.map((way, i) => {
    const side = way.family ?? `fog${String(i % FOG_ANGLES.length)}`;
    const nth = used.get(side) ?? 0;
    used.set(side, nth + 1);
    const base = way.family === null ? (FOG_ANGLES[i % FOG_ANGLES.length] ?? 0) : FAMILY_ANGLE[way.family];
    const fan = nth === 0 ? 0 : (nth % 2 === 1 ? 1 : -1) * Math.ceil(nth / 2) * FAN_DEGREES;
    return base + fan;
  });
}

/**
 * The ways of a star (use case 5): each on its family's side of `origin`, a known star where it already
 * stands. `taken` are the places of the stars already on the sky.
 */
export function waysBatch(
  origin: Star,
  offered: readonly Way[],
  known: (id: KnowledgeId) => Star | undefined,
  taken: readonly Vec3[],
): Batch {
  // A way back to the star itself goes nowhere.
  const ways = offered.filter((way) => way.to !== origin.id);
  const { right, up, outward } = compassAt(origin.position);
  const occupied = [...taken];
  const angles = wayAngles(ways);
  const stars: Star[] = [];
  ways.forEach((way, i) => {
    const already = known(way.to);
    if (already !== undefined) {
      stars.push(already);
      return;
    }
    const angle = (angles[i] ?? 0) * DEGREES;
    const side = add(scale(right, Math.cos(angle)), scale(up, Math.sin(angle)));
    const depth = scale(outward, (i % 2 === 0 ? 1 : -1) * WAY_DEPTH);
    const position = room(add(origin.position, add(scale(side, WAY_DISTANCE), depth)), occupied);
    occupied.push(position);
    stars.push({
      id: way.to,
      name: way.name,
      kind: way.kind,
      largeArea: null,
      generality: 0,
      guessed: true,
      position,
      visited: false,
    });
  });
  const threads = ways.map((way) => ({ from: origin.id, to: way.to, family: way.family }));
  return { stars, threads };
}
