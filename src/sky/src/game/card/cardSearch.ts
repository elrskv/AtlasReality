// How a writing of a card ends, judged from what the service said (spec F002, clarifications 3, 5, 6, 14).
// Pure: the state machine in `cardWriting.ts` acts on these verdicts.

import type { KnowledgeView } from '../core/model';
import type { Result } from '../core/result';

/** The kind of a writing: the card itself, or the one more paragraph («ещё»). */
export type WritingKind = 'card' | 'more';

/** What the search needs to remember of a press (a part of the note kept in the browser). */
export interface SearchNote {
  /** When the author pressed, ms by the device's clock. */
  readonly pressedAt: number;
  /** The sky has seen the service say the card is being written. */
  readonly seenWriting: boolean;
}

/**
 * What a read of the knowledge says about a writing that lost its answer:
 * - `ready`: the card is there (for «more»: it is extended);
 * - `wait`: it is being written, or the request may not have reached the lock yet;
 * - `not-written`: it was being written and is not any more, with nothing to show;
 * - `forget`: the press never reached the service (or was a trial): drop it silently;
 * - `gone`: the service says there is no such knowledge: drop it silently;
 * - `again`: no answer of the service (no connection, 5xx, a proxy): look again next time.
 */
export type SearchOutcome = 'ready' | 'wait' | 'not-written' | 'forget' | 'gone' | 'again';

/** How long a press that was never seen writing is given to reach the lock of the service, ms. */
export const FORGET_AFTER_MS = 10_000;
/** The first period of the search is fast, ms since the press. */
export const FAST_FOR_MS = 200_000;
export const FAST_PAUSE_MS = 2_000;
export const SLOW_PAUSE_MS = 5_000;

/** The table of clarification 5, row by row. */
export function searchOutcome(
  kind: WritingKind,
  answer: Result<KnowledgeView>,
  note: SearchNote,
  now: number,
): SearchOutcome {
  if (!answer.ok) {
    // Only the service's own «not found» is final; a 404 with no service body is a proxy and is tried again.
    const { code, status } = answer.error;
    return answer.error.kind === 'service' && status === 404 && code === 'not-found' ? 'gone' : 'again';
  }
  const view = answer.value;
  const done = kind === 'card' ? view.card !== null : view.card?.extended === true;
  if (done) return 'ready';
  if (view.cardWriting) return 'wait';
  if (note.seenWriting) return 'not-written';
  return now - note.pressedAt < FORGET_AFTER_MS ? 'wait' : 'forget';
}

/** How long to rest between two reads, `sincePressMs` after the press. */
export function searchPause(sincePressMs: number): number {
  return sincePressMs < FAST_FOR_MS ? FAST_PAUSE_MS : SLOW_PAUSE_MS;
}

/** What the answer to a press of the button means. */
export type PostOutcome =
  | 'ready'
  /** No answer of the service, or «already being written» (409): look for the card. */
  | 'search'
  /** The service refused: its text and «Повторить». */
  | { readonly failed: string }
  /** No answer where nothing can be searched (a trial page, a retry): «нет связи с атласом» and «Повторить». */
  | 'no-link';

/**
 * The verdict on the answer to `POST …/card` or `…/card/more`. A 409 is not an error: someone is writing it
 * (clarification 3). Without an answer of the service the card is searched for, except on a trial page and
 * for «Повторить», which only say there is no link (clarifications 5, 6, 14).
 */
export function postOutcome(result: Result<unknown>, dryPage: boolean, isRetry: boolean): PostOutcome {
  if (result.ok) return 'ready';
  const { kind, status, message, code } = result.error;
  if (status === 409) return 'search';
  // Only the service's own refusal (it names a code) is final; a 500 of a proxy proves nothing, the POST may have gone through.
  if (kind === 'service' && code !== null) return { failed: message };
  return dryPage || isRetry ? 'no-link' : 'search';
}
