// Probe 029: how a tap picks a way. Pure screen geometry, no three.js.

import type { Point } from './labels';

/** Points nearer to the origin than this (pixels) have no direction worth comparing. */
const LEAST_REACH = 6;

/** The distance from `p` to the segment `a`–`b`. */
export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const square = dx * dx + dy * dy;
  const t = square === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / square));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Scheme 1: the way a tap lands on. The ways are the segments from `origin` to each end; the nearest one
 * within `reach` pixels of the tap, or -1.
 */
export function wayUnderTap(
  origin: Point,
  tap: Point,
  ends: readonly (Point | null)[],
  reach: number,
): number {
  let best = -1;
  let bestDistance = reach;
  ends.forEach((end, i) => {
    if (end === null) return;
    const d = segmentDistance(tap, origin, end);
    if (d < bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

/**
 * Scheme 3: the way nearest by direction. The angle between the direction from `origin` to the tap and the
 * direction from `origin` to each end; the least wins, wherever the tap lies. -1 when no end has a direction.
 */
export function wayByDirection(origin: Point, tap: Point, ends: readonly (Point | null)[]): number {
  const aim = Math.atan2(tap.y - origin.y, tap.x - origin.x);
  let best = -1;
  let bestAngle = Infinity;
  ends.forEach((end, i) => {
    if (end === null || Math.hypot(end.x - origin.x, end.y - origin.y) < LEAST_REACH) return;
    const turn = Math.abs(Math.atan2(end.y - origin.y, end.x - origin.x) - aim);
    const angle = Math.min(turn, Math.PI * 2 - turn);
    if (angle < bestAngle) {
      best = i;
      bestAngle = angle;
    }
  });
  return best;
}
