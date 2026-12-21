// The search for a card whose answer was lost (spec F002, clarification 5): a read at once or after a rest,
// then by the schedule, while the press is live. Taken out of `cardWriting.ts` (plan F002 1.2, task T18); it
// works over a narrow view of the writing it serves.

import { FORGET_AFTER_MS, searchOutcome, searchPause, signOf, type WritingKind } from './cardSearch';
import { listening, rest, untilVisible } from './cardSearchWait';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import type { AtlasApi, Clock, PageSight } from '../core/ports';

/** What the search reads of a writing. */
export interface SearchRun {
  readonly kind: WritingKind;
  readonly pressedAt: number;
  readonly seenWriting: boolean;
  readonly op: string;
  /** Another tab saw the end: the wait of 10 s is over. */
  readonly lifted: boolean;
}

/** The writing a search serves: its record and its ends. */
export interface SearchHost<R extends SearchRun> {
  readonly clock: Clock;
  readonly sight: PageSight;
  /** Reads the knowledge through the book (the book accepts what it reads). */
  readonly read: AtlasApi['knowledge'];
  /** The words of a writing that was being written and is not there. */
  readonly notWritten: (kind: WritingKind) => string;
  run(id: KnowledgeId): R | undefined;
  /** The writing is still this press: nothing ended or replaced it while a call was out. */
  live(id: KnowledgeId, op: string): boolean;
  ended(id: KnowledgeId, run: R, view: KnowledgeView, saved: boolean): void;
  failed(id: KnowledgeId, run: R, text: string, final: boolean, reason: string): void;
  /** `gone`: the service no longer has the knowledge. */
  forgotten(id: KnowledgeId, run: R, gone: boolean): void;
  sawWriting(id: KnowledgeId, run: R): void;
}

/** Looks for the card: a read at once (or after a rest), then by the schedule, while this press is live. */
export async function searchFor<R extends SearchRun>(
  host: SearchHost<R>,
  id: KnowledgeId,
  op: string,
  immediate: boolean,
): Promise<void> {
  let first = immediate;
  for (;;) {
    const before = host.run(id);
    if (before?.op !== op) return;
    const { sight, clock } = host;
    if (first) await untilVisible(sight);
    else await rest(sight, clock, searchPause(clock.now() - before.pressedAt));
    if (!host.live(id, op)) return;
    // A return to the page during the read makes it old: one fresh read follows at once.
    const { value: answer, returned } = await listening(sight, host.read(id));
    first = returned;
    const run = host.run(id);
    if (!host.live(id, op) || run === undefined) return;
    // A wait another tab saw end is over: the table reads it as past its 10 s.
    const now = clock.now();
    const at = run.lifted ? Math.max(now, run.pressedAt + FORGET_AFTER_MS) : now;
    const outcome = searchOutcome(run.kind, answer, run, at);
    if (outcome === 'ready' && answer.ok) {
      host.ended(id, run, answer.value, true);
      return;
    }
    if (outcome === 'not-written') {
      // The service gave no text: the locale's words are the window's; the message says them already.
      host.failed(id, run, host.notWritten(run.kind), true, '');
      return;
    }
    if (outcome === 'forget' || outcome === 'gone') {
      host.forgotten(id, run, outcome === 'gone');
      return;
    }
    if (answer.ok && signOf(run.kind, answer.value) && !run.seenWriting) host.sawWriting(id, run);
  }
}
