// «Замер 15 с»: the frames drawn over a quiet stretch, with no input from the author, and the percentiles of the
// time between them (spec F001, clarification 16). Pure counting: the page feeds it the frame times and the
// moments the author touched anything. Nothing is allocated per frame: the intervals go into a ring.

/** What a finished run says about the time between frames, ms. */
export interface SteadyResult {
  readonly frames: number;
  readonly medianMs: number;
  readonly p90Ms: number;
  readonly p99Ms: number;
}

/** The length of the quiet stretch, ms. */
export const STEADY_MS = 15_000;

/** Intervals kept: 15 s at 500 frames a second. A faster screen overwrites the oldest. */
const RING_SLOTS = 8_192;

/** The nearest-rank percentile `share` (0–1) of the ascending `sorted`. */
function percentile(sorted: Float64Array, share: number): number {
  const rank = Math.max(Math.ceil(share * sorted.length), 1);
  return sorted[rank - 1] ?? 0;
}

export class SteadyRun {
  private readonly ring: Float64Array;
  private readonly scratch: Float64Array;
  private count = 0;
  private next = 0;
  private startedAt: number | null = null;
  private lastAt: number | null = null;
  private active = false;

  constructor(
    private readonly durationMs: number = STEADY_MS,
    slots: number = RING_SLOTS,
  ) {
    this.ring = new Float64Array(slots);
    this.scratch = new Float64Array(slots);
  }

  get running(): boolean {
    return this.active;
  }

  /** Begin a run; its clock starts at the next frame. */
  start(): void {
    this.active = true;
    this.clear();
  }

  /** The author touched something: a running run starts over. */
  restart(): void {
    if (this.active) this.clear();
  }

  cancel(): void {
    this.active = false;
    this.clear();
  }

  /**
   * A frame began at `at` (ms). Returns the result when this frame ends the run, else `null`. The first
   * frame only starts the clock: the interval before it belongs to the quiet before the run.
   */
  frame(at: number): SteadyResult | null {
    if (!this.active) return null;
    if (this.startedAt === null || this.lastAt === null) {
      this.startedAt = at;
      this.lastAt = at;
      return null;
    }
    this.ring[this.next] = at - this.lastAt;
    this.next = (this.next + 1) % this.ring.length;
    this.count = Math.min(this.count + 1, this.ring.length);
    this.lastAt = at;
    if (at - this.startedAt < this.durationMs) return null;
    this.active = false;
    return this.result();
  }

  /** Whole seconds left at `at`; the whole length before the first frame. */
  secondsLeft(at: number): number {
    if (this.startedAt === null) return Math.ceil(this.durationMs / 1_000);
    return Math.max(Math.ceil((this.durationMs - (at - this.startedAt)) / 1_000), 0);
  }

  private clear(): void {
    this.count = 0;
    this.next = 0;
    this.startedAt = null;
    this.lastAt = null;
  }

  private result(): SteadyResult {
    const sorted = this.scratch.subarray(0, this.count);
    sorted.set(this.ring.subarray(0, this.count));
    sorted.sort();
    return {
      frames: this.count,
      medianMs: percentile(sorted, 0.5),
      p90Ms: percentile(sorted, 0.9),
      p99Ms: percentile(sorted, 0.99),
    };
  }
}
