// The frame meter (`?meter`): the engine reports, the windows show. Kept in the game state because the
// windows may not know the engine (frontend standard, section 4).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import { STEADY_MS, SteadyRun, type SteadyResult } from './steadyRun';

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
  | {
      readonly state: 'done';
      readonly frameMs: number | null;
      readonly relitMs: number | null;
      /** The wait was a fence asked by a timer: the panel writes «грубо». */
      readonly rough: boolean;
    };

/**
 * The time of a frame, ms: the median of ordinary frames, and of frames that recompute the light volume of
 * the star the author stands at (`null` when none is drawn).
 */
export interface FrameTimes {
  readonly frameMs: number;
  readonly relitMs: number | null;
}

/**
 * How close the wait came to the card's own finish: `exact` by its time queries or its queue, `rough` by a
 * WebGL 2 fence asked by a timer, a few ms late (task T51; the panel writes «грубо»).
 */
export type CostPrecision = 'exact' | 'rough';

/** The cost of a frame: its times, and how they were waited for. */
export interface FrameCost extends FrameTimes {
  readonly precision: CostPrecision;
}

/** «Замер 15 с»: the frames over a quiet stretch. */
export type Steady =
  | { readonly state: 'idle' }
  | { readonly state: 'running'; readonly secondsLeft: number }
  | { readonly state: 'done'; readonly result: SteadyResult };

/** What the engine draws, as numbers; the light's volume is `null` until the engine has one. */
export interface Drawn {
  readonly stars: number;
  readonly rayMarchSteps: number;
  /** Voxels along each side of the nebula's volume. */
  readonly nebulaVoxels: number;
  /** Voxels along each side of the star's light volume; `null` where there is none. */
  readonly lightVoxels: number | null;
}

/** What the meter reads of the engine and the game, apart from the frame timer. */
export interface MeterSource {
  readonly drawn: () => Drawn;
  /** Switch the light of the star the author stands at, for comparing pictures. */
  readonly setLight: (on: boolean) => void;
}

/** Draws frames back to back and returns the median frame time with the video card's work, ms, or `null`. */
export type FrameTimer = () => Promise<FrameCost | null>;

const sameDrawn = (a: Drawn | null, b: Drawn): boolean =>
  a !== null &&
  a.stars === b.stars &&
  a.rayMarchSteps === b.rayMarchSteps &&
  a.nebulaVoxels === b.nebulaVoxels &&
  a.lightVoxels === b.lightVoxels;

export class FrameMeter {
  private readonly latest = signal<FrameStats | null>(null);
  private readonly measured = signal<Measurement>({ state: 'idle' });
  private readonly quiet = signal<Steady>({ state: 'idle' });
  private readonly drawnNow = signal<Drawn | null>(null);
  private readonly firstFrameAt = signal<number | null>(null);
  private readonly lit = signal(true);
  private readonly run = new SteadyRun();
  private lastSecondsLeft = 0;
  private timer: FrameTimer | null = null;
  private source: MeterSource | null = null;

  /** The latest averaged frame times; `null` until the first report. */
  readonly stats: ReadonlySignal<FrameStats | null> = this.latest;

  /**
   * The latest measurement. Unlike the running stats it is true even in a hidden tab, where the screen
   * gives few frames (spec F001, criterion 9).
   */
  readonly measurement: ReadonlySignal<Measurement> = this.measured;

  /** «Замер 15 с»: waiting for a quiet stretch, or its result. */
  readonly steady: ReadonlySignal<Steady> = this.quiet;

  /** What the engine draws; `null` until it is attached. */
  readonly drawn: ReadonlySignal<Drawn | null> = this.drawnNow;

  /** When the first frame began, ms from the start of the page (`performance.now()`); `null` before it. */
  readonly firstFrame: ReadonlySignal<number | null> = this.firstFrameAt;

  /** Whether the star's light is on. */
  readonly light: ReadonlySignal<boolean> = this.lit;

  report(stats: FrameStats): void {
    this.latest.value = stats;
    this.readDrawn();
  }

  /** A frame began at `at` (ms, the frame's own clock): the first one is noted, a quiet run counts it. */
  frame(at: number): void {
    this.firstFrameAt.value ??= at;
    if (!this.run.running) return;
    const result = this.run.frame(at);
    if (result !== null) {
      this.quiet.value = { state: 'done', result };
      return;
    }
    const secondsLeft = this.run.secondsLeft(at);
    if (secondsLeft !== this.lastSecondsLeft) this.showRunning(secondsLeft);
  }

  /** The engine is running and can draw frames on demand. */
  attach(timer: FrameTimer, source?: MeterSource): void {
    this.timer = timer;
    this.source = source ?? null;
    this.readDrawn();
  }

  /** Start «Замер 15 с»: the author lets go of everything; any input starts the count over. */
  startSteady(): void {
    this.run.start();
    this.showRunning(Math.ceil(STEADY_MS / 1_000));
  }

  /** The author touched the page: a running «Замер 15 с» starts over. */
  interrupt(): void {
    if (!this.run.running) return;
    this.run.restart();
    this.showRunning(Math.ceil(STEADY_MS / 1_000));
  }

  /** Turn the star's light on or off. */
  toggleLight(): void {
    this.lit.value = !this.lit.value;
    this.source?.setLight(this.lit.value);
  }

  /** Measure now; does nothing while a measurement runs or before the engine is attached. */
  async measure(): Promise<void> {
    if (this.timer === null || this.measured.value.state === 'running') return;
    this.measured.value = { state: 'running' };
    let cost: FrameCost | null = null;
    try {
      cost = await this.timer();
    } finally {
      // A failed measurement leaves no number, and the meter can measure again; the caller logs why.
      this.measured.value = {
        state: 'done',
        frameMs: cost?.frameMs ?? null,
        relitMs: cost?.relitMs ?? null,
        rough: cost?.precision === 'rough',
      };
    }
  }

  private showRunning(secondsLeft: number): void {
    this.lastSecondsLeft = secondsLeft;
    this.quiet.value = { state: 'running', secondsLeft };
  }

  private readDrawn(): void {
    const drawn = this.source?.drawn();
    if (drawn !== undefined && !sameDrawn(this.drawnNow.peek(), drawn)) this.drawnNow.value = drawn;
  }
}
