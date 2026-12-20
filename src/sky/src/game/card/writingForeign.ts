// A writing the sky did not press (spec F002, clarification 7): an accepted knowledge says a card is being
// written and no writing here knows of it — another device's. Taken out of `cardWriting.ts` (plan F002 1.2,
// task T18).

import type { WritingKind } from './cardSearch';
import type { KnowledgeId, KnowledgeView } from '../core/model';

/** What this reads of a writing. */
export interface ForeignRun {
  readonly phase: 'writing' | 'failed';
  readonly seenWriting: boolean;
  /** A note of this press is in the browser. */
  readonly noted: boolean;
}

/** The writings the rule looks through and the steps it takes. */
export interface ForeignHost<R extends ForeignRun> {
  canonicalId(id: KnowledgeId): KnowledgeId;
  runs(): Iterable<readonly [KnowledgeId, R]>;
  sawWriting(id: KnowledgeId, run: R): void;
  /** A failed press that left its note: its search goes on under the same note. */
  again(id: KnowledgeId, run: R): void;
  /** A writing of another device begins, with no button. */
  foreign(id: KnowledgeId, kind: WritingKind, view: KnowledgeView): void;
}

/** The kind comes from the first snapshot; an extended card has nothing more to write. */
export function noticeForeign<R extends ForeignRun>(host: ForeignHost<R>, view: KnowledgeView): void {
  if (!view.cardWriting) return;
  // A press is kept under the number pressed, the snapshot under the canonical one: match both canonical.
  const canonical = host.canonicalId(view.star.id);
  let id = view.star.id;
  for (const [key, run] of host.runs()) {
    if (host.canonicalId(key) !== canonical) continue;
    id = key;
    if (run.phase === 'writing') {
      // A writing seen while waiting for the answer is a writing seen (clarification 5).
      if (!run.seenWriting) host.sawWriting(id, run);
      return;
    }
    if (run.noted) {
      // The link was down: the POST may have reached the service, so its search goes on until a final outcome.
      host.again(id, run);
      return;
    }
  }
  if (view.card?.extended === true) return;
  host.foreign(id, view.card === null ? 'card' : 'more', view);
}
