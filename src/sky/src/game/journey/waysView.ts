// The ways of the current star as the author pages through them: the mode, the page, and the stars they put
// around the star. Split from the journey to keep it short.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeView } from '../core/model';
import { putWays } from '../camera/placing';
import type { StarStore } from '../sky/stars';
import { waysShown, type WaysMode, type WaysShown } from '../sky/ways';

export const WAYS_BATCH = 'ways';

export class WaysView {
  private readonly modeNow = signal<WaysMode>('explorer');
  private readonly page = signal(0);

  readonly mode: ReadonlySignal<WaysMode> = this.modeNow;
  readonly shown: ReadonlySignal<WaysShown | null>;

  constructor(
    private readonly view: ReadonlySignal<KnowledgeView | null>,
    private readonly store: StarStore,
  ) {
    this.shown = computed(() => {
      const now = this.view.value;
      return now === null ? null : waysShown(now, this.modeNow.value, this.page.value);
    });
  }

  setMode(mode: WaysMode): void {
    this.modeNow.value = mode;
    this.page.value = 0;
    this.place();
  }

  /** «Другие пути»: the next three. */
  more(): void {
    this.page.value += 1;
    this.place();
  }

  /** A star's view came: its first page. */
  reset(): void {
    this.page.value = 0;
    this.place();
  }

  /** The ways are gone from the sky (the author left the star). */
  clear(): void {
    this.store.remove(WAYS_BATCH);
  }

  /** Put the ways now shown around the current star, in place of the ways shown before. */
  private place(): void {
    const now = this.view.value;
    const shown = this.shown.value;
    if (now !== null && shown !== null) putWays(this.store, WAYS_BATCH, now.star, shown.ways);
  }
}
