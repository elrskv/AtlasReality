// Another tab's press that waits for the other operation (spec F002 1.2, clarifications 5 and 22): when the
// other ends, only the tab that pressed sends again. This tab follows the note: the owner's resend (a newer
// press moment, no wait) is searched for from that moment, under the note, with the right to settle it; a note
// gone is looked at once, without the note; a note settled by another tab is dead here — no search, no word.
// An owner that does not send within the fast part of the search (200 s) is taken for closed: this tab lets the
// press go in silence and the button comes back (the note stays for the owner). Choice of the assistant.

import { FAST_FOR_MS, searchPause } from './cardSearch';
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
  /** Lets the press go here without a search or a word; the note is not touched. */
  leave(id: KnowledgeId, run: R): void;
}

/** Follows the note until the owner sends again, the note is gone or settled, or the owner is taken for closed. */
export async function followOwner<R extends WatchRun>(
  host: WatchHost<R>,
  id: KnowledgeId,
  op: string,
): Promise<void> {
  const since = host.clock.now();
  for (;;) {
    const run = host.run(id);
    if (run?.op !== op) return;
    await rest(host.sight, host.clock, searchPause(host.clock.now() - since));
    if (!host.live(id, op)) return;
    const note = host.note(id, op);
    if (note === undefined) {
      host.adopt(id, run, null);
      return;
    }
    if (note.outcome !== null) {
      host.leave(id, run);
      return;
    }
    // A resend seen is searched for, however late it is seen; the deadline counts only while the owner waits.
    if (note.busy !== true && note.pressedAt > run.pressedAt) {
      host.adopt(id, run, note);
      return;
    }
    if (host.clock.now() - since >= FAST_FOR_MS) {
      host.leave(id, run);
      return;
    }
  }
}
