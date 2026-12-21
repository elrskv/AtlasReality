// Another tab's press that waits for the other operation (spec F002 1.2, clarifications 5 and 22): when the
// other ends, only the tab that pressed sends again. This tab follows the note: the owner's resend (a newer
// press moment, no wait) is searched for from that moment, under the note, with the right to settle it; a note
// gone or settled is looked at once, without the note. Until then this tab waits, as long as the owner does.

import { searchPause } from './cardSearch';
import { rest } from './cardSearchWait';
import type { KnowledgeId } from '../core/model';
import type { Clock, PageSight, WritingNote } from '../core/ports';

/** What the follow reads of a writing. */
export interface WatchRun {
  readonly pressedAt: number;
  readonly op: string;
}

/** The writing a follow serves. */
export interface WatchHost<R extends WatchRun> {
  readonly clock: Clock;
  readonly sight: PageSight;
  run(id: KnowledgeId): R | undefined;
  live(id: KnowledgeId, op: string): boolean;
  /** The stored note of this press, if any. */
  note(id: KnowledgeId, op: string): WritingNote | undefined;
  /** Searches from now on: `note` is the owner's resend to settle, or null to look without the note. */
  adopt(id: KnowledgeId, run: R, note: WritingNote | null): void;
}

/** Follows the note until the owner sends again or the note is gone. */
export async function followOwner<R extends WatchRun>(
  host: WatchHost<R>,
  id: KnowledgeId,
  op: string,
): Promise<void> {
  for (;;) {
    const run = host.run(id);
    if (run?.op !== op) return;
    await rest(host.sight, host.clock, searchPause(host.clock.now() - run.pressedAt));
    if (!host.live(id, op)) return;
    const note = host.note(id, op);
    if (note === undefined || note.outcome !== null) {
      host.adopt(id, run, null);
      return;
    }
    if (note.busy !== true && note.pressedAt > run.pressedAt) {
      host.adopt(id, run, note);
      return;
    }
  }
}
