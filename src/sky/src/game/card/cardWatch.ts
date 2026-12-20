// The watch over the second pass of cards (spec F002, clarification 7). The sky re-reads the knowledge it holds
// while its check is pending, and at the moments the author may have missed a change. It lives by the clock and
// the visibility of the page, never by frames. A read is the book's `knowledge`, so a stale answer is dropped
// there; every view the book accepts, whoever read it, passes the writing (a foreign writing is noticed).
//
// The read on opening the window is `CardViews`' own (it always asks afresh); here that moment only starts
// the schedule from it, so one open sends one read.

import { effect, signal, untracked, type ReadonlySignal } from '@preact/signals-core';
import type { CardWriting } from './cardWriting';
import type { KnowledgeBook } from './knowledgeBook';
import type { CardCheck, KnowledgeId, KnowledgeView } from '../core/model';
import type { Clock, PageSight } from '../core/ports';

/** A pending check is read this often, with no cutoff (the service checks in a queue). */
export const PENDING_EVERY_MS = 5_000;
/** An open window with a put-off or failed check is read this often (a window left overnight). */
export const OPEN_EVERY_MS = 10 * 60_000;
/** How often the watch looks at the clock. */
const TICK_MS = 1_000;

/** A knowledge the watch may read now. */
export interface Watched {
  readonly id: KnowledgeId;
  /** The check of its card; `none` without a card. */
  readonly check: CardCheck;
  /** Its window is open. */
  readonly windowOpen: boolean;
  /** When the knowledge was last read or accepted, ms by the clock. */
  readonly lastRead: number;
}

/** The periodic reads due at `now`: pending every 5 s, deferred or failed with the window open every 10 min. */
export function dueReads(watched: readonly Watched[], now: number, visible: boolean): KnowledgeId[] {
  if (!visible) return [];
  const due: KnowledgeId[] = [];
  for (const item of watched) {
    const every =
      item.check === 'pending'
        ? PENDING_EVERY_MS
        : item.windowOpen && (item.check === 'deferred' || item.check === 'failed')
          ? OPEN_EVERY_MS
          : null;
    if (every !== null && now - item.lastRead >= every) due.push(item.id);
  }
  return due;
}

export class CardWatch {
  private readonly wroteIds = new Set<KnowledgeId>();
  private readonly lastRead = new Map<KnowledgeId, number>();
  /** Reads out now, by knowledge (a fresh read may go beside an older one: the book drops the older answer). */
  private readonly inFlight = new Map<KnowledgeId, number>();
  private readonly seen = new Map<KnowledgeId, KnowledgeView>();
  private readonly stops: (() => void)[] = [];
  private live = true;

  /**
   * @param current the star the author is at, or `null`
   * @param opened the star whose card window is open, or `null`
   */
  constructor(
    private readonly book: KnowledgeBook,
    private readonly writing: Pick<CardWriting, 'entries' | 'noticed'>,
    private readonly clock: Clock,
    private readonly sight: PageSight,
    private readonly current: ReadonlySignal<KnowledgeId | null>,
    private readonly opened: ReadonlySignal<KnowledgeId | null>,
    /** The knowledge of the links show (F002 1.2): watched while it is shown, and read once when it begins. */
    private readonly shown: ReadonlySignal<KnowledgeId | null> = signal(null),
  ) {
    // Whatever the book accepts (a flight, a read, a write) counts as a read of that knowledge.
    this.stops.push(
      effect(() => {
        const views = this.book.views.value;
        untracked(() => {
          for (const [id, view] of views) {
            if (this.seen.get(id) === view) continue;
            this.seen.set(id, view);
            this.lastRead.set(id, this.clock.now());
            this.writing.noticed(view);
          }
        });
      }),
    );
    // Opening a window: its own read goes out from `CardViews`; the schedule counts from it.
    this.stops.push(
      effect(() => {
        const id = this.opened.value;
        if (id !== null) untracked(() => this.lastRead.set(this.book.canonicalId(id), this.clock.now()));
      }),
    );
    // A show begins: its knowledge is read once, whatever its check (a deferred or failed one has no schedule).
    this.stops.push(
      effect(() => {
        const id = this.shown.value;
        if (id === null) return;
        untracked(() => {
          this.readShown(id);
        });
      }),
    );
    this.stops.push(
      this.sight.onChange(() => {
        if (this.sight.visible()) this.onReturn();
      }),
    );
    void this.loop();
  }

  /** A card was written from this page: watch its knowledge and read it now, outside the schedule. */
  wrote(id: KnowledgeId): void {
    this.wroteIds.add(this.book.canonicalId(id));
  }

  /** `CardWriting`'s `onSaved`: a fresh read at once; the schedule goes on from it. */
  kick = (id: KnowledgeId): void => {
    this.wrote(id);
    // A hidden tab reads nothing: the return reads every watched knowledge, this one among them.
    if (this.sight.visible()) void this.read(this.book.canonicalId(id), 'kick');
  };

  dispose(): void {
    this.live = false;
    for (const stop of this.stops) stop();
    this.stops.length = 0;
  }

  /** The show of `id` began: one read now (a hidden tab reads on its return). */
  private readShown(id: KnowledgeId): void {
    const canonical = this.book.canonicalId(id);
    this.lastRead.set(canonical, this.clock.now());
    if (this.sight.visible() && this.readable(canonical)) void this.read(canonical, 'return');
  }

  /** The knowledge the watch looks after: the current star, the open window, the show, the stars written. */
  private ids(): KnowledgeId[] {
    const all = new Set(this.wroteIds);
    for (const id of [this.current.peek(), this.opened.peek(), this.shown.peek()]) {
      if (id !== null) all.add(this.book.canonicalId(id));
    }
    return [...all];
  }

  /** Whether the watch may read `id`: no pinned trial, no search of its own going on. */
  private readable(id: KnowledgeId): boolean {
    const view = this.book.peekView(id);
    if (view === undefined || view.trial !== null) return false;
    return this.writing.entries.peek().get(id)?.phase !== 'writing';
  }

  private async loop(): Promise<void> {
    for (;;) {
      await this.clock.wait(TICK_MS);
      if (!this.live) return;
      const now = this.clock.now();
      const opened = this.opened.peek();
      const openId = opened === null ? null : this.book.canonicalId(opened);
      const watched: Watched[] = [];
      for (const id of this.ids()) {
        const view = this.book.peekView(id);
        if (view === undefined || !this.readable(id)) continue;
        watched.push({
          id,
          // The AI proposing links is a pending check: the sky reads it as one, every 5 s.
          check: view.linksWriting ? 'pending' : (view.card?.check ?? 'none'),
          windowOpen: id === openId,
          lastRead: this.lastRead.get(id) ?? now,
        });
      }
      for (const id of dueReads(watched, now, this.sight.visible())) void this.read(id, 'schedule');
    }
  }

  /** The tab is back: one read per watched knowledge, whatever its check. */
  private onReturn(): void {
    for (const id of this.ids()) {
      if (this.readable(id)) void this.read(id, 'return');
    }
  }

  /**
   * Read `id`. A scheduled read waits for the one out; a return or a kick must show the state after its moment,
   * so it goes at once beside an older read. A kick reads even a knowledge whose search has just ended.
   */
  private async read(id: KnowledgeId, why: 'schedule' | 'return' | 'kick'): Promise<void> {
    const out = this.inFlight.get(id) ?? 0;
    if (out > 0 && why === 'schedule') return;
    if (why === 'kick' ? (this.book.peekView(id)?.trial ?? null) !== null : !this.readable(id)) return;
    this.inFlight.set(id, out + 1);
    this.lastRead.set(id, this.clock.now());
    try {
      await this.book.knowledge(id);
    } catch {
      // A failed read is the next scheduled one's business.
    } finally {
      const left = (this.inFlight.get(id) ?? 1) - 1;
      if (left > 0) this.inFlight.set(id, left);
      else this.inFlight.delete(id);
    }
  }
}
