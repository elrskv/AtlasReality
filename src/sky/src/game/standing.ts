// What the top bar and the ways buttons say of the current star, as signals. Split from the journey to
// keep it short.

import { computed, type ReadonlySignal } from '@preact/signals-core';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from './model';
import { areaOnSky, nameOnSky } from './placing';
import { RouteChoice } from './routeChoice';
import type { StarStore } from './stars';

export type { RouteChoice };

/** Where the author stands, as the journey keeps it. */
export interface Standing {
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  readonly cameFrom: ReadonlySignal<KnowledgeId | null>;
  readonly knowledge: ReadonlySignal<KnowledgeView | null>;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]>;
}

export interface StandingSignals {
  /** The name of the current star: the service's while it has answered, else the sky's. */
  readonly name: ReadonlySignal<string>;
  /** The large area of the current star: the service's, else the sky's, so the line does not blink on a flight. */
  readonly area: ReadonlySignal<LargeArea | null>;
  /** The next star of the route the author is on, if any. */
  readonly next: ReadonlySignal<KnowledgeId | null>;
}

/**
 * `choice`: the route the author walks, shared with the labels (BUG-018); a choice of its own when none is
 * given, which remembers nothing between page loads.
 */
export function standingSignals(
  store: StarStore,
  s: Standing,
  choice: RouteChoice = new RouteChoice(),
): StandingSignals {
  return {
    name: computed(() => s.knowledge.value?.star.name ?? nameOnSky(store, s.standingAt.value)),
    area: computed(() => s.knowledge.value?.largeAreas[0] ?? areaOnSky(store, s.standingAt.value)),
    next: computed(() => {
      const at = s.standingAt.value;
      return at === null ? null : choice.next(s.constellations.value, at, s.cameFrom.value);
    }),
  };
}
