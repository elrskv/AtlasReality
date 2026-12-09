// Finding an answer the service wrote while the connection was lost (spec F001, clarification 8; plan,
// `api/pending.ts`). The service keeps no ticket for a question, so the sky looks for it in the list of
// asked questions: newer than the newest one seen before asking, and with the same text. The time is the
// service's own; the clock of the device takes no part in the comparison.

import type { AnsweredQuestion, QuestionSummary } from './model';
import type { AtlasApi, Clock } from './ports';
import type { Result } from './result';

/** How often the list is read while an answer is awaited, ms. */
export const SEARCH_EVERY_MS = 3_000;
/** How long an answer is awaited: the AI answers within 180 s, and the answer still has to be written, ms. */
export const SEARCH_FOR_MS = 240_000;
/** Rows read per page of the list. */
export const SEARCH_PAGE_SIZE = 50;
/** The service cuts a question to this many characters (B001, `HumanText.Clean`). */
export const MAX_QUESTION = 1_000;

/** A question sent and not yet answered, kept in the session until the answer comes. */
export interface PendingQuestion {
  /** `own`: typed by the author; `next`: one of the three suggested after an answer. */
  readonly kind: 'own' | 'next';
  /** The text as typed, or the suggestion as the service gave it. */
  readonly text: string;
  /** The service's time of the newest question before this one, ms; `null` when the list was empty. */
  readonly since: number | null;
}

/** Where the pending question waits; in the browser, the session's storage. */
export interface PendingStore {
  load(): PendingQuestion | null;
  save(pending: PendingQuestion): void;
  clear(): void;
}

const BLANK = /[\p{White_Space}\p{Cc}\p{Cf}]/u;

/**
 * The question as the service stores it (B001 `HumanText.Clean`): control characters become spaces,
 * spaces collapse, the ends are trimmed, and the text is cut to 1 000 characters without splitting a pair.
 */
export function cleanQuestion(text: string): string {
  let result = '';
  let space = false;
  for (const char of text) {
    if (BLANK.test(char)) {
      space = result.length > 0;
      continue;
    }
    if (space) {
      if (result.length + 1 > MAX_QUESTION) break;
      result += ' ';
      space = false;
    }
    if (result.length + char.length > MAX_QUESTION) break;
    result += char;
  }
  return result;
}

/** Whether `row` is the answer to `pending`: asked after the mark, with the same text. */
export function isAnswerTo(pending: PendingQuestion, row: QuestionSummary): boolean {
  if (pending.since !== null && row.askedAt <= pending.since) return false;
  const wanted = pending.kind === 'own' ? cleanQuestion(pending.text) : pending.text;
  return row.question === wanted;
}

/** One pass over the list, newest first, as far as rows are newer than the mark. */
async function scan(api: AtlasApi, pending: PendingQuestion): Promise<QuestionSummary | null> {
  for (let page = 1; ; page++) {
    const rows = await api.questions(page, SEARCH_PAGE_SIZE);
    if (!rows.ok) return null;
    for (const row of rows.value) {
      if (isAnswerTo(pending, row)) return row;
      // The list runs from the newest: everything after this row is not newer than the mark.
      if (pending.since !== null && row.askedAt <= pending.since) return null;
    }
    if (rows.value.length < SEARCH_PAGE_SIZE) return null;
  }
}

/**
 * Look for the answer to `pending` every 3 seconds for 4 minutes; the full answer is read by the number
 * of the question found. `null` when it did not appear.
 */
export async function findAnswer(
  api: AtlasApi,
  clock: Clock,
  pending: PendingQuestion,
): Promise<Result<AnsweredQuestion> | null> {
  const until = clock.now() + SEARCH_FOR_MS;
  for (;;) {
    const row = await scan(api, pending);
    if (row !== null) {
      const full = await api.question(row.id);
      if (full.ok) return full;
    }
    if (clock.now() >= until) return null;
    await clock.wait(SEARCH_EVERY_MS);
  }
}
