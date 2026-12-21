// Whether the author is free (spec F002, clarification 22; plan F002 1.2, decision 1): no flight, no reveal of
// an answer, no window open, no focus in a field, the page in front. A free author gets the window or the show
// of an outcome at once; one who is not gets a message. During a flight or a reveal the author is `blocked`:
// the buttons of the line of messages do not act and its 8 s stand still.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { FieldFocus, PageSight } from '../core/ports';

/** The five things clarification 22 names. */
export interface FreeInput {
  readonly flying: boolean;
  readonly revealing: boolean;
  /** A card window, the question field or the answer window is open. */
  readonly windowOpen: boolean;
  readonly inField: boolean;
  readonly visible: boolean;
}

export function isFree(input: FreeInput): boolean {
  return !input.flying && !input.revealing && !input.windowOpen && !input.inField && input.visible;
}

export interface AuthorStateDeps {
  /** A flight goes on this moment (a flight starts between frames; the fed state lags by one). */
  readonly flying?: () => boolean;
  /** A reveal goes on this moment: a held answer may begin to gather after the frame fed the state. */
  readonly revealing?: () => boolean;
  /** Any window is open now: a card, the question field, the answer. */
  readonly windowOpen: () => boolean;
  readonly field: FieldFocus;
  readonly sight: PageSight;
}

export class AuthorState {
  private readonly flight = signal(false);
  private readonly reveal = signal(false);
  private lost = false;

  /** A flight or a reveal goes on: the buttons of the line of messages do not act, its time stands still. */
  readonly blocked: ReadonlySignal<boolean> = computed(() => this.flight.value || this.reveal.value);
  /** A flight as the frames tell it: for what is drawn (the window's «Связи»), not for deciding at a moment. */
  readonly flying: ReadonlySignal<boolean> = this.flight;

  constructor(private readonly deps: AuthorStateDeps) {}

  /**
   * The assembly feeds it once a frame; a signal changes only when the value does. When the video card is lost
   * no frame comes and the last state stays — the assembly feeds `false, false` on the loss.
   */
  feed(flying: boolean, revealing: boolean): void {
    this.lost = false;
    this.flight.value = flying;
    this.reveal.value = revealing;
  }

  /** The video card is lost: no frame comes, and a flight frozen mid-way holds no one until frames come again. */
  lose(): void {
    this.feed(false, false);
    this.lost = true;
  }

  /** Free at this moment (clarification 22). */
  free(): boolean {
    const live = this.lost ? undefined : this.deps.flying?.();
    // A reveal begun since the last frame holds at once; one ended since frees a frame later.
    const revealing = !this.lost && this.deps.revealing?.() === true;
    return isFree({
      flying: live ?? this.flight.peek(),
      revealing: revealing || this.reveal.peek(),
      windowOpen: this.deps.windowOpen(),
      inField: this.deps.field.inField(),
      visible: this.deps.sight.visible(),
    });
  }
}
