// The frame meter (`?meter`): the engine reports, the windows show. Kept in the game state because the
// windows may not know the engine (frontend standard, section 4).

import { signal, type ReadonlySignal } from '@preact/signals-core';

export interface FrameStats {
  /** Time between frames on screen, ms: what the eye gets. */
  readonly frameMs: number;
  /** Time the browser spent building one frame, ms, without waiting for the screen. */
  readonly costMs: number;
}

export class FrameMeter {
  private readonly latest = signal<FrameStats | null>(null);

  /** The latest averaged frame times; `null` until the first report. */
  readonly stats: ReadonlySignal<FrameStats | null> = this.latest;

  report(stats: FrameStats): void {
    this.latest.value = stats;
  }
}
