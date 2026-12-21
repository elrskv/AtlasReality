// The wait for the other operation (spec F002 1.2.1, clarifications 5 and 24; plan F002 1.2, decision 6): the
// service said 409 with the code of the other operation — links asked while a card is written, or a card
// asked while links are proposed. The table of the search does not act; the sky reads the knowledge by the
// schedule of the search until the other's sign is false (never seen true: 10 s), then sends its own request
// once. A card that came ends it. Over a narrow view of the writing it serves, like `writingSearch.ts`.

import { busyVerdict, searchPause, type WritingKind } from './cardSearch';
import { listening, rest, untilVisible } from './cardSearchWait';
import type { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId, KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi, Clock, PageSight } from '../core/ports';
import type { Result } from '../core/result';

/** Sends the request of a kind of writing through the book. */
export function sendWriting(
  book: KnowledgeBook,
  kind: WritingKind,
  id: KnowledgeId,
): Promise<Result<WrittenKnowledge>> {
  if (kind === 'card') return book.writeCard(id);
  return kind === 'more' ? book.writeMore(id) : book.proposeLinks(id);
}

/** What the wait reads of a writing; `seenWriting` here means: the sign of the other operation was seen. */
export interface BusyRun {
  readonly kind: WritingKind;
  readonly pressedAt: number;
  readonly seenWriting: boolean;
  readonly op: string;
}

/** The writing a wait serves: its record and its ends. */
export interface BusyHost<R extends BusyRun> {
  readonly clock: Clock;
  readonly sight: PageSight;
  /** Reads the knowledge through the book (the book accepts what it reads). */
  readonly read: AtlasApi['knowledge'];
  run(id: KnowledgeId): R | undefined;
  /** The writing is still this press: nothing ended or replaced it while a call was out. */
  live(id: KnowledgeId, op: string): boolean;
  /** The card came: the writing ends as «card». */
  ended(id: KnowledgeId, run: R, view: KnowledgeView, saved: boolean): void;
  /** `gone`: the service no longer has the knowledge. */
  forgotten(id: KnowledgeId, run: R, gone: boolean): void;
  /** The sign of the other operation was seen true. */
  sawOther(id: KnowledgeId, run: R): void;
  /** Sends the own request again, once; the count of 10 s begins anew from it. */
  resend(id: KnowledgeId, run: R): void;
}

/** Waits for the other operation: a read at once, then by the schedule of the search, while this press is live. */
export async function waitBusy<R extends BusyRun>(
  host: BusyHost<R>,
  id: KnowledgeId,
  op: string,
): Promise<void> {
  let first = true;
  for (;;) {
    const before = host.run(id);
    if (before?.op !== op) return;
    const { sight, clock } = host;
    if (first) await untilVisible(sight);
    else await rest(sight, clock, searchPause(clock.now() - before.pressedAt));
    if (!host.live(id, op)) return;
    const { value: answer, returned } = await listening(sight, host.read(id));
    first = returned;
    const run = host.run(id);
    if (!host.live(id, op) || run === undefined) return;
    if (!answer.ok) {
      // Only the service's own «not found» is final; any other failure is looked at again next time.
      if (
        answer.error.kind === 'service' &&
        answer.error.status === 404 &&
        answer.error.code === 'not-found'
      ) {
        host.forgotten(id, run, true);
        return;
      }
      continue;
    }
    const view = answer.value;
    const other = run.kind === 'links' ? view.cardWriting : view.linksWriting;
    const verdict = busyVerdict(run.kind, view, run.seenWriting, clock.now() - run.pressedAt);
    if (verdict === 'card-came') {
      host.ended(id, run, view, true);
      return;
    }
    if (verdict === 'resend') {
      host.resend(id, run);
      return;
    }
    if (other && !run.seenWriting) host.sawOther(id, run);
  }
}
