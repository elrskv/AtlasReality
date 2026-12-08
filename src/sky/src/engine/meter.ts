// Running averages of frame time and frame cost, reported a few times a second.
// The cost is the CPU time of building and submitting a frame: WebGPU runs the GPU part asynchronously, so
// GPU time is not in it. It is not comparable with the GPU timings of probes 021 and 022.

import type { FrameStats } from '../game/frameStats';
import { MAX_FRAME_SECONDS, METER_REPORT_MS, METER_SMOOTHING } from './look';

const MS_PER_SECOND = 1_000;
const MAX_FRAME_MS = MAX_FRAME_SECONDS * MS_PER_SECOND;

export class FrameClock {
  private frameMs = 0;
  private costMs = 0;
  private lastFrameAt: number | null = null;
  private lastReportAt = 0;

  constructor(private readonly report: (stats: FrameStats) => void) {}

  /**
   * A frame starts at `now` (`performance.now()` ms). Returns the seconds to advance the game by: the time
   * since the previous frame, at most {@link MAX_FRAME_SECONDS}; 0 for the first frame.
   * A gap longer than that (a pause) is left out of the average.
   */
  tick(now: number): number {
    const previous = this.lastFrameAt;
    this.lastFrameAt = now;
    if (previous === null) return 0;
    const intervalMs = now - previous;
    if (intervalMs > MAX_FRAME_MS) return MAX_FRAME_SECONDS;
    this.frameMs = this.average(this.frameMs, intervalMs);
    return intervalMs / MS_PER_SECOND;
  }

  /** The frame that started at `startedAt` took `costMs` to build and submit. */
  cost(startedAt: number, costMs: number): void {
    this.costMs = this.average(this.costMs, costMs);
    if (startedAt - this.lastReportAt >= METER_REPORT_MS && this.frameMs > 0) {
      this.lastReportAt = startedAt;
      this.report({ frameMs: this.frameMs, costMs: this.costMs });
    }
  }

  private average(current: number, sample: number): number {
    return current === 0 ? sample : current + (sample - current) * METER_SMOOTHING;
  }
}
