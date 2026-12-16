// The choice of a way by a touch (spec F001 1.4, clarification 28, «схема 3»): a tap toward a way names it (the
// way lights, the «Лететь» panel stands up) and flies nowhere; a tap where no way lies clears the choice. The
// geometry is `WayAim`'s; this keeps what was chosen and what the panel says of it. A finger only: the mouse and
// the pen name by the cursor and fly by a click as before. The choice is the star the journey names (`hinted`),
// so whatever clears that name — leaving the star, a flight, the card — clears the choice with it.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId } from './model';
import type { Plate } from './labels';
import type { PointerKind } from './input';
import type { AimResult, ScreenXY } from './wayAim';

/** What the choice reads and does of the journey. */
export interface ChoiceJourney {
  readonly hinted: ReadonlySignal<KnowledgeId | null>;
  hover(id: KnowledgeId | null): void;
  flyTo(id: KnowledgeId): Promise<unknown>;
}

/** What the choice asks of the aim. */
export interface ChoiceAim {
  at(tap: ScreenXY): AimResult | null;
}

/** The chosen way as the panel tells it: the star and the kind of the link. */
export interface ChosenWay {
  readonly name: string;
  readonly caption: string | null;
}

export class TouchChoice {
  private readonly to = signal<KnowledgeId | null>(null);

  /** The way the finger chose, while the journey still names it. */
  readonly chosen: ReadonlySignal<KnowledgeId | null>;
  /** What the «Лететь» panel says; `null` — no panel. */
  readonly way: ReadonlySignal<ChosenWay | null>;

  constructor(
    private readonly journey: ChoiceJourney,
    private readonly aim: ChoiceAim,
    plate: ReadonlySignal<Plate | null>,
    /** Whether the panel's button may act now (the reveal absorbs it). */
    private readonly open: () => boolean = () => true,
  ) {
    this.chosen = computed(() => (this.to.value === this.journey.hinted.value ? this.to.value : null));
    this.way = computed(() => {
      const shown = plate.value;
      const id = this.chosen.value;
      if (id === null || shown === null || shown.id !== id) return null;
      return { name: shown.name, caption: shown.caption };
    });
  }

  /** Whether the scheme takes a tap there (a way or a clear): no flight of the journey's own follows it. */
  takes(x: number, y: number, kind: PointerKind): boolean {
    return kind === 'touch' && this.aim.at({ x, y }) !== null;
  }

  /**
   * A tap at `x`, `y` of a finger. `true` — the scheme took it (a way was chosen or the choice cleared), the
   * journey's own two taps do not follow; `false` — the author is not at a star, the touch is the old one.
   */
  tap(x: number, y: number, kind: PointerKind): boolean {
    if (kind !== 'touch') return false;
    const result = this.aim.at({ x, y });
    if (result === null) return false;
    if (result.kind === 'way') {
      this.to.value = result.to;
      this.journey.hover(result.to);
    } else {
      this.to.value = null;
      this.journey.hover(null);
    }
    return true;
  }

  /** «Лететь»: fly to the chosen way, as a click on it does with a mouse. */
  fly(): void {
    const id = this.chosen.peek();
    if (id === null || !this.open()) return;
    this.to.value = null;
    void this.journey.flyTo(id);
  }
}
