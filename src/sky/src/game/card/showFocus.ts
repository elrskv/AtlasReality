// The focus of the sky (spec F002 1.2, plan decision 3): the four signals the threads, the labels, the finger's aim
// and the engine's close-up read in place of the journey's own, so that a links show does not have to be a
// journey. Without a show each is the journey's signal itself; during one, the star shown is the star stood at, its
// ways are all of them at once (no paging), and the star came from is none when the star shown is not ours.

import { computed, type ReadonlySignal } from '@preact/signals-core';
import type { LinksShow } from './linksShow';
import type { KnowledgeBook } from './knowledgeBook';
import type { Journey } from '../journey/journey';
import { WAYS_BATCH } from '../journey/waysView';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import type { BatchId, StarStore } from '../sky/stars';
import type { Framing } from '../camera/framing';
import { starWays, type WaysShown } from '../sky/ways';

export interface ShowFocus {
  /** The star the sky is looking at: the star shown, else the one the author stands at. */
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  /** The knowledge of that star. */
  readonly knowledge: ReadonlySignal<KnowledgeView | null>;
  /** Its ways: all at once during a show, never paged. */
  readonly ways: ReadonlySignal<WaysShown | null>;
  /** The star the author came from; none while a star that is not ours is shown. */
  readonly cameFrom: ReadonlySignal<KnowledgeId | null>;
  /** The neighbours the show lights in full brightness; empty without a show. */
  readonly lit: ReadonlySignal<ReadonlySet<KnowledgeId>>;
  /** The star shown is not the one the author stands at. */
  readonly foreign: ReadonlySignal<boolean>;
  /** The batch whose threads are not drawn: the author's own ways, while another star is shown. */
  readonly hiddenBatch: ReadonlySignal<BatchId | null>;
}

const NONE: ReadonlySet<KnowledgeId> = new Set();

/**
 * The eye keeps out of the star in focus (BUG-003): the star shown is drawn in close-up, not the one stood at.
 * Called once a frame after the journey's own `refresh`, whose star it replaces; the journey's state is untouched.
 */
export function guardFocus(
  framing: Pick<Framing, 'refresh'>,
  store: StarStore,
  focus: Pick<ShowFocus, 'standingAt'>,
): void {
  framing.refresh(store, focus.standingAt.peek());
}

export function showFocus(
  show: Pick<LinksShow, 'at' | 'view'>,
  book: Pick<KnowledgeBook, 'canonicalId'>,
  journey: Pick<Journey, 'standingAt' | 'knowledge' | 'cameFrom' | 'ways'>,
): ShowFocus {
  const foreign = computed(() => {
    const at = show.at.value;
    const standing = journey.standingAt.value;
    return at !== null && book.canonicalId(at) !== (standing === null ? null : book.canonicalId(standing));
  });
  // What the show has drawn, which changes at the swap of the turn: not the book's newest knowledge.
  const shownView = computed(() => show.view.value ?? undefined);
  const ways = computed(() => {
    const view = shownView.value;
    if (view === undefined) return journey.ways.value;
    return { ways: starWays(view), remaining: 0, canPage: false };
  });
  return {
    standingAt: computed(() => show.at.value ?? journey.standingAt.value),
    knowledge: computed(() => shownView.value ?? journey.knowledge.value),
    ways,
    cameFrom: computed(() => (foreign.value ? null : journey.cameFrom.value)),
    lit: computed(() =>
      shownView.value === undefined ? NONE : new Set((ways.value?.ways ?? []).map((way) => way.to)),
    ),
    foreign,
    hiddenBatch: computed(() => (foreign.value ? WAYS_BATCH : null)),
  };
}
