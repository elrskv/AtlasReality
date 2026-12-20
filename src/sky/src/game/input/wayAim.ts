// Naming a way by a finger (spec F001 1.4.2, clarification 28, «схема 1»): at the level of a star, a tap that
// has no star under it names the way of the current star whose thread on the screen passes nearest the tap,
// within `THREAD_RADIUS`. The choice is pure screen geometry; where the ends of the threads are comes from the
// engine through `WayProjector`. What the id does next is the journey's old touch path: named by the first tap,
// flown to by the second.

import type { KnowledgeId } from '../core/model';

/** A point on the screen, in CSS pixels. */
export interface ScreenXY {
  readonly x: number;
  readonly y: number;
}

/** The screen end of a drawn way; behind the eye — the visible end of the cut segment. */
export interface WayEnd {
  readonly to: KnowledgeId;
  readonly at: ScreenXY;
}

/** What the engine tells about the screen. */
export interface WayProjector {
  /** The author is at a star, not at the sky's general view. */
  atStarLevel(): boolean;
  /** Where the current star is on the screen, off screen too; `null` when it is behind the eye. */
  currentStar(): ScreenXY | null;
  /** The ends of the ways drawn now (the page of the explorer, or all in the atlas). */
  wayEnds(): readonly WayEnd[];
}

/** A tap nearer than this to a thread (px) names its way; a thread at exactly this distance is not taken. */
export const THREAD_RADIUS = 26;

/** The distance from `point` to the segment `a`–`b`. */
function distanceToSegment(point: ScreenXY, a: ScreenXY, b: ScreenXY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  const at = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - (a.x + dx * at), point.y - (a.y + dy * at));
}

/**
 * The way whose thread — the segment from `origin` (the current star) to the end — passes nearest `tap`, if it
 * is nearer than `THREAD_RADIUS`; otherwise `null`. Equal distances: the way listed first.
 */
export function wayByThread(origin: ScreenXY, tap: ScreenXY, ends: readonly WayEnd[]): KnowledgeId | null {
  // Every thread starts at the current star: a tap beside it is near all of them and names none.
  if (Math.hypot(tap.x - origin.x, tap.y - origin.y) < THREAD_RADIUS) return null;
  let best: { to: KnowledgeId; distance: number } | null = null;
  for (const end of ends) {
    const distance = distanceToSegment(tap, origin, end.at);
    if (distance < THREAD_RADIUS && (best === null || distance < best.distance)) {
      best = { to: end.to, distance };
    }
  }
  return best === null ? null : best.to;
}

/** Names a way by a touch on the screen; `null` — the touch is on no thread. */
export class WayAim {
  constructor(private readonly projector: WayProjector) {}

  at(tap: ScreenXY): KnowledgeId | null {
    if (!this.projector.atStarLevel()) return null;
    const origin = this.projector.currentStar();
    if (origin === null) return null;
    return wayByThread(origin, tap, this.projector.wayEnds());
  }
}
