// The links on the sky and the light of the way under the cursor (task T62; spec F001 1.3). The set of
// links is derived from what the game already keeps (the star store, the routes, the current star, the ways
// shown) and changes only when one of them does; the glow follows the star named under the cursor, and only
// a way of the current star can light (a step of a route or a trail never does).

import { computed, type ReadonlySignal } from '@preact/signals-core';
import { LinkGlow } from './linkGlow';
import { linkSet, type LinkSet } from './linkSet';
import type { ConstellationInfo, KnowledgeId } from '../core/model';
import type { BatchId, StarStore } from './stars';
import type { WaysShown } from './ways';

/** What the links are made of; `Journey` and `StarStore` are such sources. */
export interface LinkSources {
  readonly store: Pick<StarStore, 'revision' | 'threads' | 'get'>;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]>;
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  readonly ways: ReadonlySignal<WaysShown | null>;
  /** The star named under the cursor, or by the first tap on the phone. */
  readonly hinted: ReadonlySignal<KnowledgeId | null>;
  /** A batch whose threads are not drawn: the ways of the star the author stands at, while another star is shown. */
  readonly hiddenBatch?: ReadonlySignal<BatchId | null>;
}

const NOTHING: LinkSet = { links: [], crowded: false, places: new Map() };

/**
 * `?links=off` shows no ribbons: on the development server, and on the build with `?debug`, so the tester can
 * measure what the ribbons cost (criterion 9).
 */
export function linksOff(requested: string | null, allowed: boolean): boolean {
  return allowed && requested === 'off';
}

export class SkyLinks {
  /** The links on the sky; a new object whenever they change, so a reference comparison finds the change. */
  readonly set: ReadonlySignal<LinkSet>;
  readonly glow = new LinkGlow();
  private seen: LinkSet | null = null;

  constructor(
    private readonly from: LinkSources,
    options: { readonly off?: boolean } = {},
  ) {
    const off = options.off === true;
    this.set = computed(() => {
      // The revision only counts up from 0: reading it makes the set follow the store.
      if (from.store.revision.value < 0 || off) return NOTHING;
      return linkSet({
        threads: from.store.threads(from.hiddenBatch?.value ?? undefined),
        star: (id) => from.store.get(id),
        constellations: from.constellations.value,
        standingAt: from.standingAt.value,
        ways: from.ways.value?.ways ?? [],
      });
    });
  }

  /** Follow the cursor and the time: a way left out of a changed set goes out at once. */
  advance(seconds: number): void {
    const set = this.set.value;
    if (set !== this.seen) {
      this.seen = set;
      this.glow.keepOnly((id) => set.places.has(id));
    }
    const hinted = this.from.hinted.value;
    this.glow.aim(hinted !== null && set.places.has(hinted) ? hinted : null);
    this.glow.advance(seconds);
  }
}
