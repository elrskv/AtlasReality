// The turn of the ways of a star (spec F002, plan decision 6): the old ways fade over 0.4 s, the knowledge
// is swapped, the new ways grow over 0.8 s. One at a time: the ribbons hold one set. The turn runs on the
// game's frames; the engine reads `alpha` and `grow` and never writes them.

/** How long the old ways fade, and how long the new ways grow, seconds. */
export const WAYS_FADE_SECONDS = 0.4;
export const WAYS_GROW_SECONDS = 0.8;

export class WaysTurn {
  /** How visible the ways are, 0–1. */
  alpha = 1;
  /** The share of each way's length that is drawn, 0–1. */
  grow = 1;
  private elapsed = 0;
  private running = false;
  private onSwitch: (() => void) | null = null;

  /** The old ways are still fading: the swap is yet to come, and it takes whatever is newest then. */
  get fading(): boolean {
    return this.onSwitch !== null;
  }

  /** The swap still to come is `onSwitch`: no one else has begun or cancelled the turn since. */
  holds(onSwitch: () => void): boolean {
    return this.onSwitch === onSwitch;
  }

  /** The turn is on, fading or growing. */
  get turning(): boolean {
    return this.running;
  }

  /**
   * Start a turn; `onSwitch` is called once, when the old ways are gone. A turn already on starts over; ways still
   * growing fade from the length they have (no jump to their whole length).
   */
  begin(onSwitch: () => void): void {
    // A fade already running goes on from where it is: only the swap to come changes (no jump back to full).
    if (this.onSwitch !== null) {
      this.onSwitch = onSwitch;
      return;
    }
    this.onSwitch = onSwitch;
    this.running = true;
    this.elapsed = 0;
    this.alpha = 1;
  }

  /** The author left the star: the turn ends and the ways are whole at once. */
  cancel(): void {
    this.onSwitch = null;
    this.running = false;
    this.alpha = 1;
    this.grow = 1;
  }

  advance(seconds: number): void {
    if (!this.running) return;
    this.elapsed += seconds;
    if (this.onSwitch !== null) {
      if (this.elapsed < WAYS_FADE_SECONDS) {
        this.alpha = 1 - this.elapsed / WAYS_FADE_SECONDS;
        return;
      }
      const swap = this.onSwitch;
      this.onSwitch = null;
      this.alpha = 1;
      this.grow = 0;
      swap();
      // The swap may have found nothing to swap and cancelled the turn.
      if (!this.turning) return;
    }
    const grown = (this.elapsed - WAYS_FADE_SECONDS) / WAYS_GROW_SECONDS;
    if (grown >= 1) {
      this.running = false;
      this.grow = 1;
      return;
    }
    this.grow = Math.max(this.grow, grown);
  }
}
