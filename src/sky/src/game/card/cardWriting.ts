// The writings of cards in progress (spec F002, plan decision 3). One writing per knowledge, each on its own:
// a press, the wait for the service, the search for the card when the answer was lost, the end. It lives by
// the clock and the visibility of the page, never by frames, so a lost video card stops nothing. The search
// is `writingSearch.ts`, a writing of another device is `writingForeign.ts`, the words are `writingTypes.ts`.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { WritingInput } from './cardText';
import { writtenOutcome, type WritingKind } from './cardSearch';
import { waitBusy, type BusyHost } from './writingBusy';
import { noticeForeign, type ForeignHost } from './writingForeign';
import { postWriting, type PostHost } from './writingPost';
import { followOwner, type WatchHost } from './writingWatch';
import { searchFor, type SearchHost } from './writingSearch';
import type { CardWritingDeps, Writing } from './writingTypes';
import type { KnowledgeId, KnowledgeView, WrittenKnowledge } from '../core/model';
import type { WritingEnd, WritingNote, WritingOutcome } from '../core/ports';

export type { CardWritingDeps, Writing, WritingTexts } from './writingTypes';

/** The median to take when the service has not told one yet. */
const DEFAULT_P50_SECONDS = 8;

interface Run extends Writing {
  /** A note of this press is in the browser. */
  readonly noted: boolean;
  /** This tab pressed: its end is «own» (a window may open) and it erases the note (plan F002 1.2, decision 5). */
  readonly own: boolean;
  /** The tab of the note it serves; '' when there is no note. */
  readonly tab: string;
  /** Another tab saw the end and wrote it into this tab's note: the wait of 10 s is over. */
  readonly lifted: boolean;
  /** The outcome the note holds, kept when the note is rewritten (a note with an outcome stays dead for others). */
  readonly outcome: WritingOutcome | null;
  /** It waits for the other operation (`writingBusy.ts`); `seenWriting` is then the other's sign. */
  readonly busy: boolean;
}

/** What a writing begins with. */
type Start = Omit<Run, 'phase' | 'p50' | 'error' | 'retry'>;

/** What no note has decided: no outcome, the wait of 10 s not lifted, no wait for the other operation. */
const UNSETTLED = { lifted: false, outcome: null, busy: false } as const;
/** A press of this tab. */
const PRESS = { ...UNSETTLED, seenWriting: false, own: true } as const;
/** A writing of another device, seen in a snapshot: no note, no button. */
const FOREIGN = { ...UNSETTLED, seenWriting: true, noted: false, own: false, tab: '' } as const;

export class CardWriting {
  private readonly runs = new Map<KnowledgeId, Run>();
  private readonly shown = signal<ReadonlyMap<KnowledgeId, Writing>>(new Map());

  /** The writings in progress or failed, by the number of the knowledge. */
  readonly entries: ReadonlySignal<ReadonlyMap<KnowledgeId, Writing>> = this.shown;

  private readonly searching: SearchHost<Run>;

  /** The wait for the other operation (`writingBusy.ts`): the own request goes again once, the count restarts. */
  private readonly waiting: BusyHost<Run>;

  private readonly foreign: ForeignHost<Run> = {
    canonicalId: (id) => this.deps.book.canonicalId(id),
    runs: () => this.runs,
    sawWriting: this.sawWriting.bind(this),
    foreign: (id, kind, view) => {
      const start = { ...FOREIGN, kind, pressedAt: this.deps.clock.now(), op: this.mark() };
      const run = this.begin(id, start, view);
      void this.search(id, run.op, false);
    },
  };

  /** The same wait for a note of another tab: the tab that pressed sends again; this one only looks on. */
  private readonly watching: BusyHost<Run>;

  private readonly following: WatchHost<Run>;

  private readonly posting: PostHost<Run>;

  constructor(private readonly deps: CardWritingDeps) {
    const { texts } = deps;
    this.searching = {
      clock: deps.clock,
      sight: deps.sight,
      read: (id) => deps.book.knowledge(id),
      notWritten: (kind) => (kind === 'more' ? texts.notExtended : texts.notWritten),
      run: (id) => this.runs.get(id),
      live: (id, op) => this.live(id, op),
      ended: this.ended.bind(this),
      failed: this.failed.bind(this),
      forgotten: this.forgotten.bind(this),
      sawWriting: this.sawWriting.bind(this),
    };
    this.waiting = {
      ...this.searching,
      sawOther: this.sawWriting.bind(this),
      resend: (id, run) => {
        const again: Run = { ...run, pressedAt: deps.clock.now(), seenWriting: false, busy: false };
        this.set(id, again);
        if (again.noted) deps.notes.update(this.noteOf(id, again));
        // The count of the window and the ring both begin anew from the resend.
        deps.loaders.begin(id, again.pressedAt, again.kind === 'links' ? null : again.p50);
        void postWriting(this.posting, id, again, true);
      },
    };
    this.watching = {
      ...this.waiting,
      // The tab that pressed sends now: this one follows the note (`writingWatch.ts`).
      resend: (id, run) => void followOwner(this.following, id, run.op),
    };
    this.following = this.follower();
    this.posting = {
      book: deps.book,
      dryPage: deps.dryPage,
      noLink: texts.noLink,
      live: (id, op) => this.live(id, op),
      answered: this.answered.bind(this),
      search: (id, op) => void this.search(id, op, true),
      wait: this.wait.bind(this),
      failed: this.failed.bind(this),
    };
  }

  /**
   * The number the writing of `id` was pressed under: the window asks by the canonical number, a writing is kept
   * by the number pressed, and a merge may make them differ. `id` itself when nothing is written. Reactive.
   */
  keyOf(id: KnowledgeId): KnowledgeId {
    const shown = this.shown.value;
    if (shown.has(id)) return id;
    const canonical = this.deps.book.canonicalId(id);
    for (const key of shown.keys()) if (this.deps.book.canonicalId(key) === canonical) return key;
    return id;
  }

  /** What the window needs to choose the button or the wait; reactive. */
  writingInput(id: KnowledgeId): WritingInput {
    const writing = this.shown.value.get(this.keyOf(id));
    if (writing === undefined) return { phase: 'none', kind: 'card', error: null };
    const { phase, kind, error } = writing;
    return writing.retry === false ? { phase, kind, error, retry: false } : { phase, kind, error };
  }

  /** «Связи»: the AI proposes links for a knowledge with no card and no ways (B004). */
  links(id: KnowledgeId): Promise<void> {
    return this.press(id, 'links');
  }

  /** «Написать карточку». */
  write(id: KnowledgeId): Promise<void> {
    return this.press(id, 'card');
  }

  /** «Ещё». */
  more(id: KnowledgeId): Promise<void> {
    return this.press(id, 'more');
  }

  /** «Повторить» after a failure: the same kind of writing again. */
  retry(id: KnowledgeId): Promise<void> {
    const key = this.keyOf(id);
    const failed = this.runs.get(key);
    if (failed?.phase !== 'failed' || failed.retry === false) return Promise.resolve();
    this.deps.outcomes.retried(key);
    return this.press(key, failed.kind);
  }

  /**
   * At the start of the page: every live note is a writing to look for, with a read at once. This tab's own
   * note is its own writing; another tab's is looked for without the right to erase it; a note whose outcome
   * another tab already wrote is dead for every tab but the one that pressed. A note that waits for the other
   * operation goes on waiting; only the tab that pressed sends again.
   */
  resume(): void {
    const tab = this.deps.tab.get();
    for (const note of this.deps.notes.load()) {
      if (this.runs.has(note.id)) continue;
      const own = note.tab === tab;
      if (!own && note.outcome !== null) continue;
      const { kind, pressedAt, seenWriting, op, tab: noteTab, outcome } = note;
      // Another tab saw it fail or forgot it: no use waiting 10 s for the press to reach the service.
      const lifted = outcome !== null && outcome.result !== 'ready';
      const busy = note.busy === true && outcome === null;
      const pressed = { kind, pressedAt, seenWriting, op, tab: noteTab };
      const start = { ...pressed, noted: true, own, lifted, outcome, busy };
      const run = this.begin(note.id, start);
      if (busy) void waitBusy(own ? this.waiting : this.watching, note.id, run.op);
      else void this.search(note.id, run.op, true);
    }
  }

  /** An accepted knowledge: a writing it tells of and no writing here knows is another device's. */
  noticed(view: KnowledgeView): void {
    noticeForeign(this.foreign, view);
  }

  /** Following another tab's note while it waits for the other operation (`writingWatch.ts`). */
  private follower(): WatchHost<Run> {
    const { clock, sight, notes } = this.deps;
    return {
      clock,
      sight,
      run: (id) => this.runs.get(id),
      live: (id, op) => this.live(id, op),
      note: (id, op) => notes.load().find((n) => n.id === id && n.op === op),
      adopt: (id, run, note) => {
        const from =
          note === null
            ? { noted: false, pressedAt: clock.now(), seenWriting: false }
            : { noted: true, pressedAt: note.pressedAt, seenWriting: note.seenWriting };
        this.set(id, { ...run, ...from, busy: false });
        void this.search(id, run.op, true);
      },
      leave: (id) => {
        this.drop(id);
        this.deps.loaders.failed(id, clock.now());
      },
    };
  }

  private mark(): string {
    return (this.deps.random ?? (() => Math.random().toString(36).slice(2, 12)))();
  }

  private publish(): void {
    this.shown.value = new Map(this.runs);
  }

  private set(id: KnowledgeId, run: Run): void {
    this.runs.set(id, run);
    this.publish();
  }

  private drop(id: KnowledgeId): void {
    this.runs.delete(id);
    this.publish();
  }

  /** Starts a writing in the books: the entry, the ring. */
  private begin(id: KnowledgeId, start: Start, view?: KnowledgeView): Run {
    const p50 = (view ?? this.deps.book.peekView(id))?.cardWritingP50Seconds ?? DEFAULT_P50_SECONDS;
    const run: Run = { ...start, phase: 'writing', p50, error: null, retry: true };
    this.set(id, run);
    // A search of links has no usual time: no ring, no burst (clarification 24).
    this.deps.loaders.begin(id, run.pressedAt, run.kind === 'links' ? null : p50);
    return run;
  }

  private async press(id: KnowledgeId, kind: WritingKind): Promise<void> {
    if (this.runs.get(id)?.phase === 'writing') return;
    const noted = !this.deps.dryPage;
    const tab = noted ? this.deps.tab.get() : '';
    const pressedAt = this.deps.clock.now();
    const run = this.begin(id, { ...PRESS, kind, pressedAt, op: this.mark(), noted, tab });
    if (noted) this.deps.notes.save(this.noteOf(id, run));
    await postWriting(this.posting, id, run, false);
  }

  /** The other operation holds the knowledge: the note says so, so a reload or another tab waits too. */
  private wait(id: KnowledgeId, run: Run): void {
    const waiting: Run = { ...run, busy: true, seenWriting: false };
    this.set(id, waiting);
    if (waiting.noted) this.deps.notes.update(this.noteOf(id, waiting));
    void waitBusy(this.waiting, id, run.op);
  }

  /** The service answered 200: the end, or for links with nothing to show, silence. */
  private answered(id: KnowledgeId, run: Run, written: WrittenKnowledge): void {
    const verdict = writtenOutcome(run.kind, written);
    if (verdict === 'silent') this.forgotten(id, run, false);
    else this.ended(id, run, written.view, !written.dry, verdict === 'only-new');
  }

  private noteOf(id: KnowledgeId, run: Run): WritingNote {
    const { kind, tab, outcome, pressedAt, seenWriting, op, busy } = run;
    const note: WritingNote = { id, kind, tab, outcome, pressedAt, seenWriting, op };
    return busy ? { ...note, busy } : note;
  }

  /** The writing is still this press: nothing ended or replaced it while a call was out. */
  private live(id: KnowledgeId, op: string): boolean {
    const run = this.runs.get(id);
    return run?.op === op && run.phase === 'writing';
  }

  /** The card is there, written or found. */
  private ended(id: KnowledgeId, run: Run, view: KnowledgeView, saved: boolean, onlyNew = false): void {
    this.release(id, run, 'ready');
    this.drop(id);
    this.deps.loaders.ready(id, this.deps.clock.now());
    // Links that ended with a card are told as a card; the check of a card is watched, ways have none.
    const asCard = run.kind !== 'links' || view.card !== null;
    const kind = run.kind === 'links' && asCard ? 'card' : run.kind;
    const end: WritingEnd = { id, kind, result: 'ready', own: run.own, name: view.star.name, reason: '' };
    this.deps.outcomes.settled(onlyNew ? { ...end, onlyNew } : end);
    if (saved && asCard) this.deps.onSaved?.(id);
  }

  /**
   * The writing ended with nothing: the text, «Повторить», the message; the note goes when the end is final.
   * `reason` is what the message adds after the name: empty when the text only repeats the message's words.
   */
  private failed(id: KnowledgeId, run: Run, text: string, final: boolean, reason = text, retry = true): void {
    if (final) this.release(id, run, 'failed');
    this.set(id, { ...run, phase: 'failed', error: text, retry, noted: run.noted && !final });
    this.deps.loaders.failed(id, this.deps.clock.now());
    const name = this.deps.book.peekView(id)?.star.name ?? '';
    this.deps.outcomes.settled({ id, kind: run.kind, result: 'failed', own: run.own, name, reason });
  }

  /** The press is forgotten without a word: the ring goes out, the button is back. */
  private forgotten(id: KnowledgeId, run: Run, gone: boolean): void {
    this.release(id, run, 'forgotten', gone);
    this.drop(id);
    this.deps.loaders.failed(id, this.deps.clock.now());
  }

  /**
   * The note of an ended writing: the tab that pressed erases it; another tab writes the outcome into it and
   * keeps it. The service's «not found» erases it in any tab.
   */
  private release(id: KnowledgeId, run: Run, result: WritingOutcome['result'], gone = false): void {
    if (!run.noted) return;
    if (run.own || gone) this.deps.notes.remove(id, run.op);
    else this.deps.notes.settle(this.noteOf(id, run), { result, at: this.deps.clock.now() });
  }

  private search(id: KnowledgeId, op: string, immediate: boolean): Promise<void> {
    return searchFor(this.searching, id, op, immediate);
  }

  private sawWriting(id: KnowledgeId, run: Run): void {
    const seen: Run = { ...run, seenWriting: true };
    this.set(id, seen);
    if (run.noted) this.deps.notes.update(this.noteOf(id, seen));
  }
}
