// The request of a press and the verdict on its answer (spec F002 1.2, clarifications 3, 5, 6, 24): the end, the
// search, the wait for the other operation, or the service's refusal. Taken out of `cardWriting.ts`, over a
// narrow view of the writing it serves, like `writingSearch.ts`.

import { postOutcome, type WritingKind } from './cardSearch';
import { sendWriting } from './writingBusy';
import type { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId, WrittenKnowledge } from '../core/model';

/** What the send reads of a writing. */
export interface PostRun {
  readonly kind: WritingKind;
  readonly op: string;
}

/** The writing a send serves: its record and its ends. */
export interface PostHost<R extends PostRun> {
  readonly book: KnowledgeBook;
  readonly dryPage: boolean;
  /** «нет связи с атласом». */
  readonly noLink: string;
  /** The writing is still this press: nothing ended or replaced it while a call was out. */
  live(id: KnowledgeId, op: string): boolean;
  /** The service answered 200. */
  answered(id: KnowledgeId, run: R, written: WrittenKnowledge): void;
  /** No answer of the service: look for the result. */
  search(id: KnowledgeId, op: string): void;
  /** The other operation holds the knowledge: wait for it (`writingBusy.ts`). */
  wait(id: KnowledgeId, run: R): void;
  failed(id: KnowledgeId, run: R, text: string, final: boolean, reason?: string, retry?: boolean): void;
}

/** Sends the request of a writing and acts on the answer; `resent`: the one send after waiting for the other operation. */
export async function postWriting<R extends PostRun>(
  host: PostHost<R>,
  id: KnowledgeId,
  run: R,
  resent: boolean,
): Promise<void> {
  const result = await sendWriting(host.book, run.kind, id);
  if (!host.live(id, run.op)) return;
  const verdict = postOutcome(result, host.dryPage, run.kind);
  // A second 409, whatever its code: no more waiting, the service's text and «Повторить» (clarification 5).
  const again = resent && !result.ok && result.error.status === 409;
  const outcome = again ? { failed: result.error.message, retry: true } : verdict;
  if (outcome === 'ready' && result.ok) {
    host.answered(id, run, result.value);
  } else if (outcome === 'search') {
    host.search(id, run.op);
  } else if (outcome === 'busy') {
    host.wait(id, run);
  } else if (outcome === 'no-link') {
    // A trial page keeps no note: nothing to look for.
    host.failed(id, run, host.noLink, false);
  } else if (typeof outcome === 'object') {
    host.failed(id, run, outcome.failed, true, outcome.failed, outcome.retry);
  }
}
