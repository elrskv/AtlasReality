// Running averages of frame time and frame cost, reported a few times a second.
// The cost is the CPU time of building and submitting a frame: WebGPU runs the GPU part asynchronously, so
// GPU time is not in it. It is not comparable with the GPU timings of probes 021 and 022.

import { TimestampQuery, type Renderer } from 'three/webgpu';
import type { CostPrecision, FrameStats, FrameTimes } from '../../game/meter/frameStats';
import { fenceWaiter, type FenceSource } from '../platform/glWait';
import { canTimeGpu } from '../platform/gpu';
import { MAX_FRAME_SECONDS, METER_REPORT_MS, METER_SMOOTHING } from '../core/look';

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

/**
 * Draw `frames` frames back to back with `draw`, each until `wait` says the video card is done with it
 * (`false`: the browser cannot say), and return the median time of one, ms; `null` when it cannot say.
 */
export async function medianFrameMs(
  frames: number,
  draw: () => void,
  wait: () => Promise<boolean>,
): Promise<number | null> {
  const times = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    const startedAt = performance.now();
    draw();
    if (!(await wait())) return null;
    times[i] = performance.now() - startedAt;
  }
  times.sort();
  return times[Math.floor(frames / 2)] ?? null;
}

/** Frames drawn with the light volume recomputed in each: enough for a median, few enough to be quick. */
const RELIT_FRAMES = 9;

/** The light volume of the star the author stands at, as the frame cost drives it. */
export interface Relight {
  /** Recompute the volume in every frame (`true`), or as the game does (`false`). */
  force(on: boolean): void;
  /** Whether the volume is drawn and recomputed now: the light is on. */
  active(): boolean;
}

/**
 * The cost of a frame: the median of `frames` frames of the game loop's own step; where `relight` is given
 * (the light volume is drawn), also the median of frames that each recompute it — a recompute frame, which a
 * median of ordinary frames would hide (spec F001, clarification 16). None when the light was off at the
 * start or was switched during the measure: the two medians would not then be of the same scene. `null`
 * when the browser cannot wait.
 */
export async function frameCost(
  frames: number,
  draw: () => void,
  wait: () => Promise<boolean>,
  relight: Relight | null,
): Promise<FrameTimes | null> {
  const litAtStart = relight?.active() ?? false;
  const seen = { switched: false };
  const switched = (): boolean => seen.switched;
  const watched = (): void => {
    if ((relight?.active() ?? false) !== litAtStart) seen.switched = true;
    draw();
  };
  const frameMs = await medianFrameMs(frames, watched, wait);
  if (frameMs === null) return null;
  if (relight === null || !litAtStart || switched()) return { frameMs, relitMs: null };
  relight.force(true);
  let relitMs: number | null;
  try {
    relitMs = await medianFrameMs(RELIT_FRAMES, watched, wait);
  } finally {
    relight.force(false);
  }
  return { frameMs, relitMs: switched() || !relight.active() ? null : relitMs };
}

/** A wait for the frame just drawn, and how close to the card's own finish it ends. */
export interface GpuWait {
  readonly wait: () => Promise<boolean>;
  readonly precision: CostPrecision;
}

/** What the wait is chosen by: the engine's options. */
export interface GpuWaitSource {
  /** The renderer was made with time queries: WebGPU's, or WebGL 2's where its context has them. */
  readonly timeGpu: boolean;
  readonly device: GPUDevice | null;
  readonly gl: FenceSource | null;
}

/**
 * How to wait until the video card has finished the frame just drawn: by reading back the frame's timestamp
 * queries (WebGPU's where the device has them, or WebGL 2's `EXT_disjoint_timer_query_webgl2`), else by the
 * WebGPU queue's own «work done», else, on WebGL 2 (`gl`), by a fence asked by a timer — rough, a few ms
 * late (task T51); `null` with neither a device nor a context.
 */
export function gpuWaiter(renderer: Renderer, { timeGpu, device, gl }: GpuWaitSource): GpuWait | null {
  if (timeGpu && (device === null || canTimeGpu(device))) {
    const wait = async (): Promise<boolean> =>
      (await renderer.resolveTimestampsAsync(TimestampQuery.RENDER)) !== undefined;
    return { wait, precision: 'exact' };
  }
  const queue = device?.queue;
  if (queue !== undefined) {
    const wait = async (): Promise<boolean> => {
      await queue.onSubmittedWorkDone();
      return true;
    };
    return { wait, precision: 'exact' };
  }
  return gl === null ? null : { wait: fenceWaiter(gl), precision: 'rough' };
}
