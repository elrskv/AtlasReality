// Choosing a way by a touch (spec F001 1.4, clarification 28, «схема 3»): the touch names a direction from
// the current star, and the way whose end lies nearest to that direction on the screen is chosen. The
// choice is pure screen geometry; where the ends are comes from the engine through `WayProjector`.

import type { KnowledgeId } from './model';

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

/** What a touch does to the choice: a way is chosen, or the choice is cleared. */
export type AimResult = { readonly kind: 'way'; readonly to: KnowledgeId } | { readonly kind: 'clear' };

/** What the engine tells about the screen. */
export interface WayProjector {
  /** The author is at a star, not at the sky's general view. */
  atStarLevel(): boolean;
  /** Where the current star is on the screen; `null` when it is off screen. */
  currentStar(): ScreenXY | null;
  /** The ends of the ways drawn now (the page of the explorer, or all in the atlas). */
  wayEnds(): readonly WayEnd[];
}

/** A touch closer than this to the current star clears the choice (px). */
export const CLEAR_RADIUS = 24;

/** Angles closer than this (radians) are equal: the end nearer the touch wins. */
const EQUAL_ANGLE = 1e-6;

function angleBetween(a: ScreenXY, b: ScreenXY): number {
  const cross = a.x * b.y - a.y * b.x;
  const dot = a.x * b.x + a.y * b.y;
  return Math.abs(Math.atan2(cross, dot));
}

/**
 * The way chosen by a touch at `tap` from the star at `origin`. A star without ways, or a touch within
 * 24 px of the star, clears the choice (spec F001, clarification 28). The smallest angle wins; equal
 * angles — the end nearer `tap`.
 */
export function wayByDirection(origin: ScreenXY, tap: ScreenXY, ends: readonly WayEnd[]): AimResult {
  const aim = { x: tap.x - origin.x, y: tap.y - origin.y };
  if (ends.length === 0 || Math.hypot(aim.x, aim.y) < CLEAR_RADIUS) return { kind: 'clear' };
  let best: { to: KnowledgeId; angle: number; near: number } | null = null;
  for (const end of ends) {
    const angle = angleBetween(aim, { x: end.at.x - origin.x, y: end.at.y - origin.y });
    const near = Math.hypot(end.at.x - tap.x, end.at.y - tap.y);
    const better =
      best === null ||
      angle < best.angle - EQUAL_ANGLE ||
      (Math.abs(angle - best.angle) <= EQUAL_ANGLE && near < best.near);
    if (better) best = { to: end.to, angle, near };
  }
  return best === null ? { kind: 'clear' } : { kind: 'way', to: best.to };
}

/** Chooses a way by a touch on the screen; `null` — the touch is not for the choice (as before 1.4). */
export class WayAim {
  constructor(private readonly projector: WayProjector) {}

  at(tap: ScreenXY): AimResult | null {
    if (!this.projector.atStarLevel()) return null;
    const origin = this.projector.currentStar();
    if (origin === null) return null;
    return wayByDirection(origin, tap, this.projector.wayEnds());
  }
}
