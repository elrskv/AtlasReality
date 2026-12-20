// The links show (spec F002 1.2, clarification 23; plan decisions 3 and 4): the ways of one star, all at once,
// as a focus over the sky and not a journey. The class keeps one state, the star shown; the signals the sky reads
// come from `showFocus`. It starts and ends by the turn of the ways (the sky's one `WaysTurn`), puts its stars
// in a batch of their own, and puts the camera back when it ends. It writes nothing: no visit, no trail.

import { effect, signal, untracked, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeBook } from './knowledgeBook';
import type { ViewMemory } from '../camera/framing';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import { putWays } from '../camera/placing';
import type { Vec3 } from '../core/vec';
import type { StarStore } from '../sky/stars';
import { sameWays, starWays } from '../sky/ways';
import type { WaysTurn } from '../sky/waysTurn';

/** The batch of the stars the show puts around the star shown. */
export const SHOW_BATCH = 'links-show';
/** The one star of the show whose card was opened: it stays until the next show puts its own stars. */
export const KEPT_BATCH = 'links-show-kept';

/** Why a show ended: Escape or «Назад»; a tap on the empty sky; a flight; a window; an answer; no ways left. */
export type ShowEnd = 'escape' | 'empty' | 'flight' | 'window' | 'answer' | 'ways';

/** The camera as the show uses it: `Framing` is such a camera. */
export interface ShowCamera {
  remember(): ViewMemory;
  restore(memory: ViewMemory): void;
  star(position: Vec3): void;
}

/** The knowledge the show reads: `KnowledgeBook` is such a book. */
export type ShowBook = Pick<KnowledgeBook, 'views' | 'peekView' | 'canonicalId'>;

export interface ShowDeps {
  readonly store: StarStore;
  readonly book: ShowBook;
  readonly camera: ShowCamera;
  /** The sky's one turn of ways. */
  readonly turn: Pick<WaysTurn, 'begin' | 'cancel' | 'fading' | 'holds'>;
  readonly journey: {
    readonly standingAt: ReadonlySignal<KnowledgeId | null>;
    /** The star whose card window is open. */
    readonly card: ReadonlySignal<KnowledgeId | null>;
  };
  /** Any other window is open (the question field, the answer window): ends the show like the card's. */
  readonly windows?: ReadonlySignal<boolean>;
  /** The director: an answer held for the transfer, or being revealed. */
  readonly answer: { readonly ready: ReadonlySignal<boolean>; readonly revealing: ReadonlySignal<boolean> };
  /** The camera is still gliding to a view; to tell when the view before the show is back. */
  readonly gliding?: () => boolean;
}

export class LinksShow {
  private readonly shown = signal<KnowledgeId | null>(null);
  private readonly coming = signal(false);
  /** The star the show was begun for: set from `begin` to `end`, the shown one only after the turn swapped. */
  private target: KnowledgeId | null = null;
  /** Where the author stood when the show began; another place means a flight. */
  private standing: KnowledgeId | null = null;
  /** The view before the show, kept while the show is on and while it fades back. */
  private memory: ViewMemory | null = null;
  private readonly drawnView = signal<KnowledgeView | null>(null);
  private recalled = false;
  /** The callback of the turn that is ours and has not run; it is lost when someone else cancels the turn. */
  private pending: (() => void) | null = null;
  /** A callback waiting for the card's turn to swap: the one turn holds one callback, and the card's is not ours to drop. */
  private queued: (() => void) | null = null;
  private readonly stops: (() => void)[] = [];

  /** The star shown now, `null` before the first turn swapped and after the last one. */
  readonly at: ReadonlySignal<KnowledgeId | null> = this.shown;
  /** The knowledge whose ways are drawn now: changes at the swap of the turn, with the stars of the show. */
  readonly view: ReadonlySignal<KnowledgeView | null> = this.drawnView;
  /** The show has ended and its threads still fade. */
  readonly returning: ReadonlySignal<boolean> = this.coming;

  constructor(private readonly deps: ShowDeps) {
    const { journey, answer, book } = deps;
    this.stops.push(
      effect(() => {
        const standing = journey.standingAt.value;
        const windowOpen = journey.card.value !== null || deps.windows?.value === true;
        const answering = answer.ready.value || answer.revealing.value;
        untracked(() => {
          this.watchAuthor(standing, windowOpen, answering);
        });
      }),
      effect(() => {
        // Whatever the book accepts: other ways are drawn anew, none left ends the show.
        const views = book.views.value;
        untracked(() => {
          this.watchWays(views);
        });
      }),
    );
  }

  /**
   * Show the ways of `id`. Nothing is shown (`false`) when an answer waits for its transfer or comes, when the
   * knowledge has no ways, or when the sky does not show its star. A show going on is replaced; the view to put back
   * stays the first one.
   */
  begin(id: KnowledgeId): boolean {
    const { book, store, camera, answer, journey } = this.deps;
    if (answer.ready.peek() || answer.revealing.peek()) return false;
    const target = book.canonicalId(id);
    const view = book.peekView(target);
    const position = store.get(target)?.position;
    if (view === undefined || position === undefined || starWays(view).length === 0) return false;
    this.memory ??= camera.remember();
    this.standing = journey.standingAt.peek();
    this.target = target;
    this.coming.value = false;
    this.recalled = false;
    camera.star(position);
    this.turnTo(() => {
      this.swap(target);
    });
    return true;
  }

  /**
   * End the show. A flight to a neighbour or an answer ends it at once (a flight keeps the camera; an answer gets the
   * view before the show back before it gathers); the rest fade the threads and put the camera back.
   */
  end(why: ShowEnd): void {
    if (this.target === null) return;
    this.target = null;
    if (why === 'flight' || why === 'answer') {
      this.stopNow(why === 'answer');
      return;
    }
    this.coming.value = true;
    this.recall();
    this.turnTo(() => {
      this.clear();
    });
  }

  /** A show is on or beginning: begun and not ended (the star may not be swapped in yet, or fading back). */
  get active(): boolean {
    return this.target !== null;
  }

  /**
   * The game's frame, after the card's: a callback that waited for the card's turn to swap starts its own turn now,
   * and a turn of ours that someone else cancelled is given up (a show that was fading back is over).
   */
  advance(): void {
    if (this.deps.turn.fading) return;
    const queued = this.queued;
    this.queued = null;
    if (queued !== null) {
      this.launch(queued);
    } else if (this.pending !== null) {
      this.pending = null;
      if (this.coming.value && this.target === null) this.clear();
    }
  }

  /** The author has to wait for the show: its threads fade, or the camera is still coming back. */
  busy(): boolean {
    if (this.coming.value) return true;
    if (!this.recalled) return false;
    if (this.deps.gliding?.() === true) return true;
    this.recalled = false;
    return false;
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    this.stops.length = 0;
    this.target = null;
    this.stopNow(false);
  }

  /** Turn the ways to `swap` — at once, or after the card's turn, whose callback is not ours to drop. */
  private turnTo(swap: () => void): void {
    // A turn that fades to a callback of ours is ours to replace; only another's (the card's) is waited for.
    const ours = this.pending !== null && this.deps.turn.holds(this.pending);
    if (this.deps.turn.fading && !ours) this.queued = swap;
    else this.launch(swap);
  }

  private launch(swap: () => void): void {
    this.queued = null;
    const run = (): void => {
      this.pending = null;
      swap();
    };
    this.pending = run;
    this.deps.turn.begin(run);
  }

  /** The middle of the turn: the newest ways of `id` replace the ones drawn. */
  private swap(id: KnowledgeId): void {
    const view = this.deps.book.peekView(id);
    if (this.target !== id) return;
    const ways = view === undefined ? [] : starWays(view);
    if (view === undefined || ways.length === 0) {
      this.target = null;
      this.stopNow(true);
      return;
    }
    this.shown.value = id;
    this.drawnView.value = view;
    putWays(this.deps.store, SHOW_BATCH, view.star, ways);
    this.deps.store.remove(KEPT_BATCH);
  }

  /** The author or the answer changed what the show stands on. */
  private watchAuthor(standing: KnowledgeId | null, windowOpen: boolean, answering: boolean): void {
    if (this.target === null) {
      // A show fading back is over when the author flies on or an answer comes: the turn may be taken from it.
      if (this.coming.value && (answering || standing !== this.standing)) this.stopNow(false);
      return;
    }
    if (answering) this.end('answer');
    else if (standing !== this.standing) this.end('flight');
    else if (windowOpen) this.end('window');
  }

  /** The book holds other knowledge: the show of `target` is drawn anew, or ends without ways. */
  private watchWays(views: ReadonlyMap<KnowledgeId, KnowledgeView>): void {
    const target = this.target;
    if (target === null) return;
    const view = views.get(target);
    const ways = view === undefined ? [] : starWays(view);
    const drawn = this.drawnView.peek();
    if (ways.length === 0) this.end('ways');
    else if (this.shown.peek() !== target || view === undefined) return;
    else if (drawn === null || !sameWays(ways, starWays(drawn))) {
      this.turnTo(() => {
        this.swap(target);
      });
    } else if (view !== drawn) {
      // The same threads, other marks («✓», «создано ИИ», a card in place of proposed links): no new fade.
      this.drawnView.value = view;
    }
  }

  /**
   * The show is over this moment: no fading, the stars gone; the camera comes back when `restore`. The turn is
   * cancelled unless it is the card's fade with its swap still to come.
   */
  private stopNow(restore: boolean): void {
    // Our own swap still pending: cancel it. Someone else's (the card began a turn in the same pass): leave it.
    const ours = this.pending !== null && this.deps.turn.holds(this.pending);
    if (ours || !this.deps.turn.fading) this.deps.turn.cancel();
    this.pending = null;
    this.queued = null;
    if (restore) this.recall();
    this.clear();
  }

  private recall(): void {
    if (this.memory === null) return;
    this.deps.camera.restore(this.memory);
    this.recalled = true;
  }

  private clear(): void {
    if (this.target === null) this.memory = null;
    this.coming.value = false;
    this.shown.value = null;
    this.drawnView.value = null;
    // The star whose card is open stays on the sky even if only the show placed it: «Связи» in that card needs it.
    const open = this.deps.journey.card.peek();
    const keep =
      open !== null && this.deps.store.shows(SHOW_BATCH, open) ? this.deps.store.get(open) : undefined;
    this.deps.store.remove(SHOW_BATCH);
    if (keep !== undefined && this.deps.store.get(keep.id) === undefined) {
      this.deps.store.put(KEPT_BATCH, { stars: [keep], threads: [] });
    }
  }
}
