// The knowledge behind the card window (task T24). The card of the current star is the knowledge the
// journey already holds; the card of a foreign star is asked of the service once and remembered until the
// page reloads — the author is not flown there (spec F001, section «Поведение»).

import { computed, effect, signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId, KnowledgeView } from './model';
import type { AtlasApi } from './ports';

/** What the card window shows now. */
export type CardState =
  | { readonly status: 'closed' }
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'shown'; readonly view: KnowledgeView };

export class CardViews {
  private readonly known = signal<ReadonlyMap<KnowledgeId, KnowledgeView>>(new Map());
  private readonly asking = new Set<KnowledgeId>();
  /** The cards the service could not give; each fails on its own, whichever is wanted now. */
  private readonly failed = signal<ReadonlySet<KnowledgeId>>(new Set());
  private readonly stop: () => void;

  readonly state: ReadonlySignal<CardState>;

  /**
   * @param wanted the star whose card the author asked to open, or `null`
   * @param current the current star as the journey holds it
   */
  constructor(
    private readonly api: AtlasApi,
    private readonly wanted: ReadonlySignal<KnowledgeId | null>,
    private readonly current: ReadonlySignal<KnowledgeView | null>,
  ) {
    this.state = computed((): CardState => {
      const id = this.wanted.value;
      if (id === null) return { status: 'closed' };
      const view = this.viewOf(id);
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

  private viewOf(id: KnowledgeId): KnowledgeView | undefined {
    const now = this.current.value;
    return now?.star.id === id ? now : this.known.value.get(id);
  }

  private ask(id: KnowledgeId): void {
    // `peek`: the journey moving on must not make the effect ask again.
    const now = this.current.peek();
    if (now?.star.id === id || this.known.peek().has(id) || this.asking.has(id)) return;
    this.failed.value = new Set([...this.failed.peek()].filter((other) => other !== id));
    this.asking.add(id);
    const failed = (): void => {
      this.failed.value = new Set(this.failed.peek()).add(id);
    };
    void this.api
      .knowledge(id)
      .then((result) => {
        if (!result.ok) {
          failed();
          return;
        }
        this.known.value = new Map(this.known.peek()).set(id, result.value);
      })
      .catch(failed)
      .finally(() => {
        this.asking.delete(id);
      });
  }
}
