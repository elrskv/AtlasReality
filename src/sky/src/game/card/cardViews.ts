// The knowledge behind the card window (task T24, rewritten in F002 T03). Every card, the current star's or
// a foreign one's, is the knowledge the book holds; a card the book lacks is asked of the service once and
// stays in the book until the page reloads — the author is not flown there (spec F001, section «Поведение»).

import { computed, effect, signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import type { KnowledgeBook } from './knowledgeBook';

/** What the card window shows now. */
export type CardState =
  | { readonly status: 'closed' }
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'shown'; readonly view: KnowledgeView };

export class CardViews {
  private readonly asking = new Set<KnowledgeId>();
  /** The cards the service could not give; each fails on its own, whichever is wanted now. */
  private readonly failed = signal<ReadonlySet<KnowledgeId>>(new Set());
  private readonly stop: () => void;

  readonly state: ReadonlySignal<CardState>;

  /** @param wanted the star whose card the author asked to open, or `null` */
  constructor(
    private readonly book: KnowledgeBook,
    private readonly wanted: ReadonlySignal<KnowledgeId | null>,
  ) {
    this.state = computed((): CardState => {
      const id = this.wanted.value;
      if (id === null) return { status: 'closed' };
      const view = this.book.view(id);
      if (view !== undefined) return { status: 'shown', view };
      return { status: this.failed.value.has(id) ? 'failed' : 'loading' };
    });
    // Asking is a reaction to the wish, not part of the state: a reopened failed card asks again.
    this.stop = effect(() => {
      const id = this.wanted.value;
      if (id !== null) this.ask(id);
    });
  }

  /** Stop reacting; for tests and for the page's end. */
  dispose(): void {
    this.stop();
  }

  private ask(id: KnowledgeId): void {
    // Opening a window always asks afresh (another device may have extended the card or the check may have
    // ended); the held view shows meanwhile. A pinned trial view is never read over. `peekView` and `peek`:
    // the book changing must not make the effect ask again.
    if ((this.book.peekView(id)?.trial ?? null) !== null || this.asking.has(id)) return;
    this.failed.value = new Set([...this.failed.peek()].filter((other) => other !== id));
    this.asking.add(id);
    const failed = (): void => {
      this.failed.value = new Set(this.failed.peek()).add(id);
    };
    void this.book
      .knowledge(id)
      .then((result) => {
        if (!result.ok) failed();
      })
      .catch(failed)
      .finally(() => {
        this.asking.delete(id);
      });
  }
}
