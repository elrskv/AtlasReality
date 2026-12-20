// Finding an answer the service wrote while the connection was lost (spec F001, clarification 18). Every
// send of a question has a number of its own; the sky keeps the send with its number until it has an
// outcome, and after a lost connection or a reload asks the service for the question by that number.

import type { AnsweredQuestion, QuestionId } from '../core/model';
import type { AtlasApi, Clock } from '../core/ports';
import type { Failure, Result } from '../core/result';

/** How often the service is asked while an answer is awaited, ms. */
export const SEARCH_EVERY_MS = 3_000;
/** How long an answer is awaited from the send: the service waits for the AI up to 180 s, ms. */
export const SEARCH_FOR_MS = 200_000;
/** A look at the service gets at least this long, ms, even at the end of the window. */
export const SEARCH_LEAST_LOOK_MS = 1_000;
/** The longest question the field takes; the service brings it to `SubmissionText.Canonical` (B001 1.4). */
export const MAX_QUESTION = 1_000;

/** What was sent: the author's own question, or suggested question `n` of the answer `from`. */
export type Sent =
  | { readonly kind: 'own'; readonly text: string }
  | { readonly kind: 'next'; readonly from: QuestionId; readonly n: 1 | 2 | 3 };

/** A question sent and not yet answered, kept in the session until the answer comes. */
export interface PendingQuestion {
  /** The number of this send, a UUID version 4: the `Idempotency-Key` of every try of it. */
  readonly number: string;
  readonly sent: Sent;
  /** When the send, or its last «Повторить», started, ms since the epoch: the search runs 200 s from it. */
  readonly sentAt: number;
  /**
   * An older page kept it: whether it was sent dry cannot be told, so it is only looked for by its number,
   * and never sent again («Повторить» is not offered).
   */
  readonly seekOnly?: true;
  /**
   * The send ended in a 5xx (the service's, or of the search by the number): a reload then looks for the
   * number once instead of waiting out the window (`findAfterFailure`, clarification 18, TD-43).
   */
  readonly failed?: true;
}

/** Where the pending question waits; in the browser, the session's storage. */
export interface PendingStore {
  load(): PendingQuestion | null;
  save(pending: PendingQuestion): void;
  clear(): void;
}

/**
 * The search goes on: no connection, a reply that could not be read, or the service has nothing written under
 * the number yet (404) or is still writing it (409). Any other error of the service is final.
 */
const isNotYet = (error: Failure): boolean =>
  error.status === undefined || error.status === 404 || error.status === 409;

/**
 * Ask the service for the question of `pending` every 3 seconds until 200 seconds have passed since it was
 * sent. 404 and 409 mean «not yet» and are not told to the author; so does a lost connection. Any other
 * error of the service is final and is returned. `null` when no answer was found in time.
 * (An offline failure has no status, so the one test covers it.) The window holds: each wait and each look
 * gets only the time left (a look at least {@link SEARCH_LEAST_LOOK_MS}); the service is always looked at
 * once, also on a reload after the window.
 */
export async function findAnswer(
  api: AtlasApi,
  clock: Clock,
  pending: PendingQuestion,
): Promise<Result<AnsweredQuestion> | null> {
  const until = pending.sentAt + SEARCH_FOR_MS;
  for (;;) {
    const found = await api.bySubmission(pending.number, Math.max(until - clock.now(), SEARCH_LEAST_LOOK_MS));
    if (found.ok) return found;
    if (!isNotYet(found.error)) return found;
    const left = until - clock.now();
    if (left <= 0) return null;
    await clock.wait(Math.min(SEARCH_EVERY_MS, left));
  }
}

/**
 * A reload after a send that ended in a 5xx: the window of the send is not waited out, the service is asked
 * once. 200 is the answer; 404 is `null` (the send is over, nothing was written: «ответ не найден»); 409 (still
 * being written) and no connection go on as {@link findAnswer} does, a window of 200 seconds from now; any
 * other error of the service, 5xx included, is final and is returned.
 */
export async function findAfterFailure(
  api: AtlasApi,
  clock: Clock,
  pending: PendingQuestion,
): Promise<Result<AnsweredQuestion> | null> {
  // The window opens at the reload, before the first look and the wait after it.
  const from = clock.now();
  const first = await api.bySubmission(pending.number, SEARCH_FOR_MS);
  if (first.ok) return first;
  if (first.error.status === 404) return null;
  if (!isNotYet(first.error)) return first;
  await clock.wait(Math.min(SEARCH_EVERY_MS, Math.max(from + SEARCH_FOR_MS - clock.now(), 0)));
  return findAnswer(api, clock, { ...pending, sentAt: from });
}
