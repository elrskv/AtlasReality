// The writings of cards in progress (spec F002, plan decision 3). One writing per knowledge, each on its own:
// a press, the wait for the service, the search for the card when the answer was lost, the end. It lives by
// the clock and the visibility of the page, never by frames, so a lost video card stops nothing.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { WritingInput } from './cardText';
import { postOutcome, searchOutcome, searchPause, type WritingKind } from './cardSearch';
import { listening, rest, untilVisible } from './cardSearchWait';
import type { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import type {
  CardBuzz,
  Clock,
  LoaderSink,
  NoticeSink,
  PageSight,
  WritingNote,
  WritingNotes,
} from '../core/ports';

/** A writing as the window and the sky see it. */
export interface Writing {
  readonly kind: WritingKind;
  /** `writing`: waiting for the card; `failed`: ended with nothing, «Повторить» is offered. */
  readonly phase: 'writing' | 'failed';
  /** When it began, ms by the device's clock (for a foreign writing: when it was first seen). */
  readonly pressedAt: number;
  /** The service's median time of writing, seconds. */
  readonly p50: number;
  /** The sky has seen the service say the card is being written. */
  readonly seenWriting: boolean;
  /** A random mark of the press; whatever belongs to an older press is ignored. */
  readonly op: string;
  /** The text for a failed writing. */
  readonly error: string | null;
}

/** The words the state machine itself has to say (from the locale). */
export interface WritingTexts {
  /** No link with the atlas (a trial page, or «Повторить» that did not go out). */
  readonly noLink: string;
  /** The card was being written and is not there. */
  readonly notWritten: string;
  /** The extension was being written and is not there. */
  readonly notExtended: string;
}

export interface CardWritingDeps {
  readonly book: KnowledgeBook;
  readonly clock: Clock;
  readonly sight: PageSight;
  readonly notes: WritingNotes;
  readonly loaders: LoaderSink;
  readonly notices: NoticeSink;
  readonly buzz: CardBuzz;
  readonly texts: WritingTexts;
  /** The page is a trial page (`?dry`): no notes are kept. */
  readonly dryPage: boolean;
  /** A card of `id` was written or found: the check of it is to be watched (`CardWatch.kick`). */
  readonly onSaved?: (id: KnowledgeId) => void;
  /** A random mark for a press; replaced in tests. */
  readonly random?: () => string;
}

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

  constructor(private readonly deps: CardWritingDeps) {}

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
    this.deps.notices.retried(key);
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

  /**
   * An accepted knowledge: if it says a card is being written and no writing here knows of it, it is another
   * device's (clarification 7). The kind comes from the first snapshot; the wait has no button.
   */
  noticed(view: KnowledgeView): void {
    if (!view.cardWriting) return;
    // A press is kept under the number pressed, the snapshot under the canonical one: match both canonical.
    const canonical = this.deps.book.canonicalId(view.star.id);
    let id = view.star.id;
    for (const [key, run] of this.runs) {
      if (this.deps.book.canonicalId(key) !== canonical) continue;
      id = key;
      if (run.phase === 'writing') {
        // A writing seen while waiting for the answer is a writing seen (clarification 5).
        if (!run.seenWriting) this.sawWriting(id, run);
        return;
      }
      if (run.noted) {
        // A failed press that left its note (the link was down): the POST may have reached the service, so
        // its search goes on under the same note, until a final outcome.
        const again: Run = { ...run, phase: 'writing', error: null, seenWriting: true };
        this.set(id, again);
        this.deps.notes.update(this.noteOf(id, again));
        this.deps.loaders.begin(id, again.pressedAt, again.p50);
        void this.search(id, again.op, false);
        return;
      }
    }
    if (view.card?.extended === true) return;
    const kind: WritingKind = view.card === null ? 'card' : 'more';
    const run = this.begin(id, kind, this.deps.clock.now(), true, this.mark(), false, view);
    void this.search(id, run.op, false);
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
    return {
      id,
      kind: run.kind,
      tab: '',
      outcome: null,
      pressedAt: run.pressedAt,
      seenWriting: run.seenWriting,
      op: run.op,
    };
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
    const at = this.deps.clock.now();
    this.deps.loaders.ready(id, at);
    this.deps.buzz.buzz();
    if (run.kind === 'card') this.deps.notices.written(id, view.star.name);
    else this.deps.notices.extended(id, view.star.name);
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
    if (run.kind === 'card') this.deps.notices.failed(id, name, reason);
    else this.deps.notices.moreFailed(id, name, reason);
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

  /** Looks for the card: a read at once (or after a rest), then by the schedule, while this press is live. */
  private async search(id: KnowledgeId, op: string, immediate: boolean): Promise<void> {
    let first = immediate;
    for (;;) {
      const before = this.runs.get(id);
      if (before?.op !== op) return;
      const { sight, clock } = this.deps;
      if (first) await untilVisible(sight);
      else await rest(sight, clock, searchPause(clock.now() - before.pressedAt));
      if (!this.live(id, op)) return;
      // A return to the page during the read makes it old: one fresh read follows at once.
      const { value: answer, returned } = await listening(sight, this.deps.book.knowledge(id));
      first = returned;
      const run = this.runs.get(id);
      if (!this.live(id, op) || run === undefined) return;
      const outcome = searchOutcome(run.kind, answer, run, this.deps.clock.now());
      if (outcome === 'ready' && answer.ok) {
        this.ended(id, run, answer.value, true);
        return;
      }
      if (outcome === 'not-written') {
        const text = run.kind === 'card' ? this.deps.texts.notWritten : this.deps.texts.notExtended;
        // The service gave no text: the locale's words are the window's; the message says them already.
        this.failed(id, run, text, true, '');
        return;
      }
      if (outcome === 'forget' || outcome === 'gone') {
        this.forgotten(id, run);
        return;
      }
      if (answer.ok && answer.value.cardWriting && !run.seenWriting) this.sawWriting(id, run);
    }
  }

  private sawWriting(id: KnowledgeId, run: Run): void {
    const seen: Run = { ...run, seenWriting: true };
    this.set(id, seen);
    if (run.noted) this.deps.notes.update(this.noteOf(id, seen));
  }
}
