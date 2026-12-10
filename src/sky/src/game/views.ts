// The three distances of the camera (game design, section 5): a star, a constellation, the whole sky.
// Near a star and a constellation the eye stands on the side of the centre and looks out, so what lies
// behind the star is open space rather than the crowded core; the whole sky is seen from outside.
// The distances were set for a 55° lens and grew by tan(27.5°)/tan(24°) ≈ 1.17 with the 48° one, so each
// view frames the same height as before.

import { orbitFrom, type Orbit } from './camera';
import { add, distance, length, normalize, scale, UP, ZERO, type Vec3 } from './vec';

export type Level = 'star' | 'constellation' | 'sky';

/** The camera's vertical field of view, degrees: probe 021's lens; wider stretches the stars at a wide screen's sides (BUG-002, §125). */
export const FIELD_OF_VIEW_DEG = 48;

/** How far the eye stands from a star (its ways in view); the least it stands from a constellation's middle. */
export const STAR_DISTANCE = 222;
const CONSTELLATION_MIN_DISTANCE = 304;
/** A constellation fills the screen when the eye stands this many of its spreads away. */
const CONSTELLATION_FRAME = 2.8;
/** The whole sky: this many of its radii away, a little from above. */
const SKY_FRAME = 2.7;
const SKY_SIDE: Vec3 = [0, 0.35, 1];
/** How much the eye rises above the line to the centre, so the view is not flat-on. */
const LIFT = 0.3;
/** The whole sky is never seen from nearer than this: farther than any constellation is framed from. */
const SKY_MIN_DISTANCE = 820;
/** From this distance on the eye is at the whole sky's level: a constellation of spread 260 framed. */
const SKY_LEVEL_FROM = 730;
/** How far the ways reach from their star to any side, with room for a finger: all of it is in view. */
export const WAYS_REACH = 95;
const HALF_VIEW = Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);

/**
 * How much farther than on a wide screen every view stands on a screen `aspect` wide (width over height):
 * a narrow screen steps back until the ways of a star fit across it. 1 on a wide screen.
 */
function narrowness(aspect: number): number {
  return Math.max(1, WAYS_REACH / (HALF_VIEW * Math.min(aspect, 1)) / STAR_DISTANCE);
}

/** Looking at the star at `position` from the side of the centre, on a screen `aspect` wide. */
export function starOrbit(position: Vec3, aspect = 1): Orbit {
  const inward = normalize(scale(position, -1), [0, 0, -1]);
  return orbitFrom(position, add(inward, scale(UP, LIFT)), STAR_DISTANCE * narrowness(aspect));
}

/** Looking at the stars at `positions` as one constellation. */
export function constellationOrbit(positions: readonly Vec3[], aspect = 1): Orbit {
  if (positions.length === 0) return skyOrbit([], aspect);
  const middle = scale(positions.reduce(add, ZERO), 1 / positions.length);
  const spread = positions.reduce((top, p) => Math.max(top, distance(p, middle)), 0);
  const inward = normalize(scale(middle, -1), [0, 0, -1]);
  const reach = Math.max(CONSTELLATION_MIN_DISTANCE, spread * CONSTELLATION_FRAME) * narrowness(aspect);
  return orbitFrom(middle, add(inward, scale(UP, LIFT)), reach);
}

/** The whole sky from outside, every star in view. */
export function skyOrbit(positions: readonly Vec3[], aspect = 1): Orbit {
  const radius = positions.reduce((top, p) => Math.max(top, length(p)), 0);
  const reach = Math.max(radius * SKY_FRAME, SKY_MIN_DISTANCE) * narrowness(aspect);
  return orbitFrom(ZERO, SKY_SIDE, reach);
}

/** Which of the three distances the eye is at, on a screen `aspect` wide. */
export function levelAt(eyeDistance: number, aspect = 1): Level {
  const d = eyeDistance / narrowness(aspect);
  if (d < (STAR_DISTANCE + CONSTELLATION_MIN_DISTANCE) / 2) return 'star';
  return d < SKY_LEVEL_FROM ? 'constellation' : 'sky';
}
