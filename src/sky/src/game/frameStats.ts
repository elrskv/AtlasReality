// The frame meter (`?meter`): the engine reports, the windows show. Kept in the game state because the
// windows may not know the engine (frontend standard, section 4).

import { signal, type ReadonlySignal } from '@preact/signals-core';

export interface FrameStats {
  /** Time between frames on screen, ms: what the eye gets. */
  readonly frameMs: number;
  /** Time the processor spent building and submitting one frame, ms; the video card works after it. */
  readonly costMs: number;
}

/** A measurement on demand: frames drawn back to back, off the screen's rhythm. */
export type Measurement =
  | { readonly state: 'idle' }
  | { readonly state: 'running' }
  /**
   * Median time of one frame from the start of drawing until the video card has finished it, ms;
   * `null` where the browser gives no way to wait for the video card.
   */
  | { readonly state: 'done'; readonly frameMs: number | null };

/** Draws frames back to back and returns the median frame time with the video card's work, ms, or `null`. */
export type FrameTimer = () => Promise<number | null>;

export class FrameMeter {
  private readonly latest = signal<FrameStats | null>(null);
  private readonly measured = signal<Measurement>({ state: 'idle' });
  private timer: FrameTimer | null = null;

  /** The latest averaged frame times; `null` until the first report. */
  readonly stats: ReadonlySignal<FrameStats | null> = this.latest;

  /**
   * The latest measurement. Unlike the running stats it is true even in a hidden tab, where the screen
   * gives few frames (spec F001, criterion 9).
   */
  readonly measurement: ReadonlySignal<Measurement> = this.measured;

  report(stats: FrameStats): void {
    this.latest.value = stats;
  }

  /** The engine is running and can draw frames on demand. */
  attach(timer: FrameTimer): void {
    this.timer = timer;
  }

  /** Measure now; does nothing while a measurement runs or before the engine is attached. */
  async measure(): Promise<void> {
    if (this.timer === null || this.measured.value.state === 'running') return;
    this.measured.value = { state: 'running' };
    let frameMs: number | null = null;
    try {
      frameMs = await this.timer();
    } finally {
      // A failed measurement leaves no number, and the meter can measure again; the caller logs why.
      this.measured.value = { state: 'done', frameMs };
    }
  }
}
