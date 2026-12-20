// The writings of cards in progress (spec F002, plan decision 3). One writing per knowledge, each on its own:
// a press, the wait for the service, the search for the card when the answer was lost, the end. It lives by
// the clock and the visibility of the page, never by frames, so a lost video card stops nothing. The search
// is `writingSearch.ts`, a writing of another device is `writingForeign.ts`, the words are `writingTypes.ts`.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { WritingInput } from './cardText';
import { postOutcome, type WritingKind } from './cardSearch';
import { noticeForeign, type ForeignHost } from './writingForeign';
import { searchFor, type SearchHost } from './writingSearch';
import type { CardWritingDeps, Writing } from './writingTypes';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import type { WritingNote } from '../core/ports';

export type { CardWritingDeps, Writing, WritingTexts } from './writingTypes';

/** The median to take when the service has not told one yet. */
const DEFAULT_P50_SECONDS = 8;

interface Run extends Writing {
  /** A note of this press is in the browser. */
  readonly noted: boolean;
}

export class CardWriting {
  private readonly runs = new Map<KnowledgeId, Run>();
  private readonly shown = signal<ReadonlyMap<KnowledgeId, Writing>>(new Map());

  /** The writings in progress or failed, by the number of the knowledge. */
  readonly entries: ReadonlySignal<ReadonlyMap<KnowledgeId, Writing>> = this.shown;

  private readonly searching: SearchHost<Run>;

  private readonly foreign: ForeignHost<Run> = {
    canonicalId: (id) => this.deps.book.canonicalId(id),
    runs: () => this.runs,
    sawWriting: this.sawWriting.bind(this),
    again: (id, run) => {
      const again: Run = { ...run, phase: 'writing', error: null, seenWriting: true };
      this.set(id, again);
      this.deps.notes.update(this.noteOf(id, again));
      this.deps.loaders.begin(id, again.pressedAt, again.p50);
      void this.search(id, again.op, false);
    },
    foreign: (id, kind, view) => {
      const run = this.begin(id, kind, this.deps.clock.now(), true, this.mark(), false, view);
      void this.search(id, run.op, false);
    },
  };

  constructor(private readonly deps: CardWritingDeps) {
    const { texts } = deps;
    this.searching = {
      clock: deps.clock,
      sight: deps.sight,
      read: (id) => deps.book.knowledge(id),
      notWritten: (kind) => (kind === 'card' ? texts.notWritten : texts.notExtended),
      run: (id) => this.runs.get(id),
      live: (id, op) => this.live(id, op),
      ended: this.ended.bind(this),
      failed: this.failed.bind(this),
      forgotten: this.forgotten.bind(this),
      sawWriting: this.sawWriting.bind(this),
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
    return writing === undefined
      ? { phase: 'none', kind: 'card', error: null }
      : { phase: writing.phase, kind: writing.kind, error: writing.error };
  }

  /** «Написать карточку». */
  write(id: KnowledgeId): Promise<void> {
    return this.press(id, 'card', false);
  }

  /** «Ещё». */
  more(id: KnowledgeId): Promise<void> {
    return this.press(id, 'more', false);
  }

  /** «Повторить» after a failure: the same kind of writing again. */
  retry(id: KnowledgeId): Promise<void> {
    const key = this.keyOf(id);
    const failed = this.runs.get(key);
    if (failed?.phase !== 'failed') return Promise.resolve();
    this.deps.outcomes.retried(key);
    return this.press(key, failed.kind, true);
  }

  /** At the start of the page: every note found is a writing to look for, with a read at once. */
  resume(): void {
    for (const note of this.deps.notes.load()) {
      // A note of the links is not written by this machine yet (plan F002 1.2, task T20).
      if (this.runs.has(note.id) || note.kind === 'links') continue;
      const run = this.begin(note.id, note.kind, note.pressedAt, note.seenWriting, note.op, true);
      void this.search(note.id, run.op, true);
    }
  }

  /** An accepted knowledge: a writing it tells of and no writing here knows is another device's. */
  noticed(view: KnowledgeView): void {
    noticeForeign(this.foreign, view);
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
  private begin(
    id: KnowledgeId,
    kind: WritingKind,
    pressedAt: number,
    seenWriting: boolean,
    op: string,
    noted: boolean,
    view?: KnowledgeView,
  ): Run {
    const p50 = (view ?? this.deps.book.peekView(id))?.cardWritingP50Seconds ?? DEFAULT_P50_SECONDS;
    const run: Run = { kind, phase: 'writing', pressedAt, p50, seenWriting, op, error: null, noted };
    this.set(id, run);
    this.deps.loaders.begin(id, pressedAt, p50);
    return run;
  }

  private async press(id: KnowledgeId, kind: WritingKind, isRetry: boolean): Promise<void> {
    if (this.runs.get(id)?.phase === 'writing') return;
    const noted = !this.deps.dryPage;
    const run = this.begin(id, kind, this.deps.clock.now(), false, this.mark(), noted);
    if (noted) this.deps.notes.save(this.noteOf(id, run));
    const result = await (kind === 'card' ? this.deps.book.writeCard(id) : this.deps.book.writeMore(id));
    if (!this.live(id, run.op)) return;
    const outcome = postOutcome(result, this.deps.dryPage, isRetry);
    if (outcome === 'ready' && result.ok) {
      this.ended(id, run, result.value.view, !result.value.dry);
    } else if (outcome === 'search') {
      void this.search(id, run.op, true);
    } else if (outcome === 'no-link') {
      // The note stays: the request may have reached the service, and a reload looks for the card.
      this.failed(id, run, this.deps.texts.noLink, false);
    } else if (typeof outcome === 'object') {
      this.failed(id, run, outcome.failed, true);
    }
  }

  private noteOf(id: KnowledgeId, run: Run): WritingNote {
    // The tab and the outcome of a note are filled by task T20 of plan F002 1.2.
    const { kind, pressedAt, seenWriting, op } = run;
    return { id, kind, tab: '', outcome: null, pressedAt, seenWriting, op };
  }

  /** The writing is still this press: nothing ended or replaced it while a call was out. */
  private live(id: KnowledgeId, op: string): boolean {
    const run = this.runs.get(id);
    return run?.op === op && run.phase === 'writing';
  }

  /** The card is there, written or found. */
  private ended(id: KnowledgeId, run: Run, view: KnowledgeView, saved: boolean): void {
    this.erase(id, run);
    this.drop(id);
    this.deps.loaders.ready(id, this.deps.clock.now());
    const { kind } = run;
    this.deps.outcomes.settled({ id, kind, result: 'ready', own: true, name: view.star.name, reason: '' });
    if (saved) this.deps.onSaved?.(id);
  }

  /**
   * The writing ended with nothing: the text, «Повторить», the message; the note goes when the end is final.
   * `reason` is what the message adds after the name: empty when the text only repeats the message's words.
   */
  private failed(id: KnowledgeId, run: Run, text: string, final: boolean, reason = text): void {
    if (final) this.erase(id, run);
    this.set(id, { ...run, phase: 'failed', error: text, noted: run.noted && !final });
    this.deps.loaders.failed(id, this.deps.clock.now());
    const name = this.deps.book.peekView(id)?.star.name ?? '';
    this.deps.outcomes.settled({ id, kind: run.kind, result: 'failed', own: true, name, reason });
  }

  /** The press is forgotten without a word: the ring goes out, the button is back. */
  private forgotten(id: KnowledgeId, run: Run): void {
    this.erase(id, run);
    this.drop(id);
    this.deps.loaders.failed(id, this.deps.clock.now());
  }

  private erase(id: KnowledgeId, run: Run): void {
    if (run.noted) this.deps.notes.remove(id, run.op);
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
