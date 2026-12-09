// What the top bar and the ways buttons say of the current star, as signals. Split from the journey to
// keep it short.

import { computed, type ReadonlySignal } from '@preact/signals-core';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from './model';
import { areaOnSky, nameOnSky } from './placing';
import type { StarStore } from './stars';
import { nextOnRoute } from './ways';

/** Where the author stands, as the journey keeps it. */
export interface Standing {
  readonly at: ReadonlySignal<KnowledgeId | null>;
  readonly came: ReadonlySignal<KnowledgeId | null>;
  readonly view: ReadonlySignal<KnowledgeView | null>;
  readonly routes: ReadonlySignal<readonly ConstellationInfo[]>;
}

export interface StandingSignals {
  /** The name of the current star: the service's while it has answered, else the sky's. */
  readonly name: ReadonlySignal<string>;
  /** The large area of the current star: the service's, else the sky's, so the line does not blink on a flight. */
  readonly area: ReadonlySignal<LargeArea | null>;
  /** The next star of the route the author is on, if any. */
  readonly next: ReadonlySignal<KnowledgeId | null>;
}

export function standingSignals(store: StarStore, s: Standing): StandingSignals {
  return {
    name: computed(() => s.view.value?.star.name ?? nameOnSky(store, s.at.value)),
    area: computed(() => s.view.value?.largeAreas[0] ?? areaOnSky(store, s.at.value)),
    next: computed(() => {
      const at = s.at.value;
      return at === null ? null : nextOnRoute(s.routes.value, at, s.came.value);
    }),
  };
}
