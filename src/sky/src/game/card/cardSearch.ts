// How a writing of a card ends, judged from what the service said (spec F002, clarifications 3, 5, 6, 14).
// Pure: the state machine in `cardWriting.ts` acts on these verdicts.

import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import type { Result } from '../core/result';

/** The kind of a writing: the card itself, the one more paragraph («ещё»), or the links the AI proposes. */
export type WritingKind = 'card' | 'more' | 'links';

/** The sign of the service that this kind of writing is going on: `linksWriting` for links, else `cardWriting`. */
export const signOf = (kind: WritingKind, view: KnowledgeView): boolean =>
  kind === 'links' ? view.linksWriting : view.cardWriting;

/** The end of a writing as the view shows it: a card (extended, for «ещё») — or, for links, ways. */
const finished = (kind: WritingKind, view: KnowledgeView): boolean =>
  kind === 'more' ? view.card?.extended === true : view.card !== null;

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
  // Links end with a card as well, or with ways once the sign is down; with neither the service has nothing to
  // say (clarification 24). Ways seen while the sign is still up are not the end yet.
  if (finished(kind, view)) return 'ready';
  if (signOf(kind, view)) return 'wait';
  if (kind === 'links' && view.ways.length > 0) return 'ready';
  if (note.seenWriting) return kind === 'links' ? 'forget' : 'not-written';
  return now - note.pressedAt < FORGET_AFTER_MS ? 'wait' : 'forget';
}

/**
 * What a read says to a press the service refused with the other operation's 409 (plan F002 1.2, decision 6):
 * the sign of the other operation (`cardWriting` for links, `linksWriting` for the rest) is waited out — if it was
 * never seen true, 10 s from the press (or from the last send) — then the own request goes once. A card that came
 * ends the wait without a send.
 */
export function busyVerdict(
  kind: WritingKind,
  view: KnowledgeView,
  seenOther: boolean,
  sinceMs: number,
): 'wait' | 'resend' | 'card-came' {
  if (finished(kind, view)) return 'card-came';
  if (kind === 'links' ? view.cardWriting : view.linksWriting) return 'wait';
  return seenOther || sinceMs >= FORGET_AFTER_MS ? 'resend' : 'wait';
}

/** How long to rest between two reads, `sincePressMs` after the press. */
export function searchPause(sincePressMs: number): number {
  return sincePressMs < FAST_FOR_MS ? FAST_PAUSE_MS : SLOW_PAUSE_MS;
}

/**
 * What an answer 200 says of the press: `ready` (a card, or for links ways), `only-new` (a trial answer of links
 * whose every way leads to new knowledge, which the sky lacks), `silent` (links with nothing to show: the press is
 * forgotten without a word, clarification 24).
 */
export function writtenOutcome(
  kind: WritingKind,
  written: WrittenKnowledge,
): 'ready' | 'only-new' | 'silent' {
  const { view, dry, untargeted } = written;
  if (kind !== 'links' || view.card !== null || view.ways.length > 0) return 'ready';
  return dry && untargeted > 0 ? 'only-new' : 'silent';
}

/** What the answer to a press of the button means. */
export type PostOutcome =
  | 'ready'
  /** No answer of the service, or «already being written» (409) by this very operation: look for the result. */
  | 'search'
  /** The other operation holds the knowledge (409 with its code): wait for it, then send once (`writingBusy.ts`). */
  | 'busy'
  /** The service refused: its text; «Повторить» unless `retry` is false (the same refusal would come again). */
  | { readonly failed: string; readonly retry: boolean }
  /** No answer where nothing can be searched (a trial page): «нет связи с атласом» and «Повторить». */
  | 'no-link';

/** The code of a 409 that names the operation which holds the knowledge: the card's for links, links' for the rest. */
const otherCode = (writing: WritingKind): string =>
  writing === 'links' ? 'card-in-progress' : 'links-in-progress';

/**
 * The verdict on the answer to `POST …/card`, `…/card/more` or `…/links`. A 409 is not an error: someone is
 * writing it (clarification 3), told apart only by its code: the other operation's is waited for, any other is
 * searched for as before; on a trial page every 409 is the service's text and «Повторить» (clarification 6).
 * Without an answer of the service the result is searched for, the first press and «Повторить» alike; a
 * trial page only says there is no link (clarifications 5, 6, 14).
 */
export function postOutcome(
  result: Result<unknown>,
  dryPage: boolean,
  writing: WritingKind = 'card',
): PostOutcome {
  if (result.ok) return 'ready';
  const { kind, status, message, code } = result.error;
  if (status === 409) {
    if (dryPage) return { failed: message, retry: true };
    return code === otherCode(writing) ? 'busy' : 'search';
  }
  // Only the service's own refusal (it names a code) is final; a 500 of a proxy proves nothing, the POST may have gone through.
  if (kind === 'service' && code !== null) {
    return { failed: message, retry: status !== 404 && code !== 'dry-run-forbidden' };
  }
  return dryPage ? 'no-link' : 'search';
}
