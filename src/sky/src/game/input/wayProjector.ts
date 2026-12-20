// What `WayAim` asks of the screen, answered from the engine's projection and the game's state (spec F001 1.4,
// clarification 28; task T71). The nearest-thread choice is `wayAim.ts`; here the ends of the ways are put
// on the screen, the end of a way that runs behind the eye being the visible end of the cut segment.

import type { ReadonlySignal } from '@preact/signals-core';
import type { Projector, ScreenPoint } from '../labels/labels';
import type { KnowledgeId } from '../core/model';
import type { Star } from '../sky/stars';
import { lerp, type Vec3 } from '../core/vec';
import type { Level } from '../camera/views';
import type { ScreenXY, WayEnd, WayProjector } from './wayAim';
import type { WaysShown } from '../sky/ways';

/** Halvings that find where a segment goes behind the eye: the end is within a millionth of the segment. */
const CUT_STEPS = 20;

const fresh = (): ScreenPoint => ({ x: 0, y: 0, depth: 0, scale: 0, radius: 0 });

/**
 * Where the segment from `from` (a point in front of the eye) to `to` ends on the screen: `to`'s own point, or,
 * when `to` is behind the eye, the last point of the segment the eye can still see. `null` when `from` is
 * itself behind the eye. A thread cut that way is the visible part of the thread, which is what a tap on it
 * can hit.
 */
export function wayEndOnScreen(projector: Projector, from: Vec3, to: Vec3): ScreenXY | null {
  const point = fresh();
  if (projector.project(to, point)) return { x: point.x, y: point.y };
  if (!projector.project(from, point)) return null;
  let seen = 0;
  let behind = 1;
  for (let i = 0; i < CUT_STEPS; i++) {
    const middle = (seen + behind) / 2;
    if (projector.project(lerp(from, to, middle), point)) seen = middle;
    else behind = middle;
  }
  projector.project(lerp(from, to, seen), point);
  return { x: point.x, y: point.y };
}

/** The game's state the choice reads. */
export interface WaySky {
  readonly level: ReadonlySignal<Level>;
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  /** The ways drawn now: the explorer's page, or all of the card in the atlas. */
  readonly ways: ReadonlySignal<WaysShown | null>;
}

/**
 * The `WayProjector` of the sky. `projector` is the engine, or `null` before it exists: then the author is at
 * no star and a touch is not for the choice.
 */
export function wayProjector(
  sky: WaySky,
  stars: { get(id: KnowledgeId): Star | undefined; isHidden?(id: KnowledgeId): boolean },
  projector: () => Projector | null,
): WayProjector {
  const standing = (): Star | undefined => {
    const id = sky.standingAt.value;
    return id === null ? undefined : stars.get(id);
  };
  return {
    atStarLevel: () => projector() !== null && sky.level.value === 'star' && standing() !== undefined,
    currentStar: () => {
      const eye = projector();
      const star = standing();
      if (eye === null || star === undefined) return null;
      const point = fresh();
      // Off screen too: after a pan the threads still run across the screen from a star beyond its edge.
      if (!eye.project(star.position, point)) return null;
      return { x: point.x, y: point.y };
    },
    wayEnds: () => {
      const eye = projector();
      const from = standing();
      if (eye === null || from === undefined) return [];
      const ends: WayEnd[] = [];
      for (const { to } of sky.ways.value?.ways ?? []) {
        // A star the fog has not reached is not a way to choose yet.
        if (stars.isHidden?.(to) === true) continue;
        const star = stars.get(to);
        const at = star === undefined ? null : wayEndOnScreen(eye, from.position, star.position);
        if (at !== null) ends.push({ to, at });
      }
      return ends;
    },
  };
}
