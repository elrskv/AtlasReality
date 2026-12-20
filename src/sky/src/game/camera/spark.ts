// The traveller's spark (game design, section 4: «Где я?»): it stands at the current star and, in a
// flight, runs along the thread to the next one. The engine reads `at` every frame.

import type { MutableVec } from './camera';
import type { KnowledgeId } from '../core/model';
import type { Vec3 } from '../core/vec';

/** How long the spark takes along the thread, seconds. */
export const FLIGHT_SECONDS = 1.4;
/** No run is shorter than this, so that a zero time never divides. */
const MIN_SECONDS = 0.05;

interface Run {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly star: KnowledgeId;
  /** How long this run takes: the answer reveal sets its own time for the carried flight. */
  readonly seconds: number;
  elapsed: number;
}

export class Spark {
  private run: Run | null = null;
  /** Who waits for the end of the run under way (`ended`). */
  private waiters: (() => void)[] = [];
  /** Where the spark is; rewritten in place. */
  readonly at: MutableVec = { x: 0, y: 0, z: 0 };
  shown = false;

  /** A run is under way. */
  get flying(): boolean {
    return this.run !== null;
  }

  /** Where the spark is, as a new vector (for events, not frames). */
  position(): Vec3 {
    return [this.at.x, this.at.y, this.at.z];
  }

  /**
   * Settles when the run under way is over, however it ends: it arrives, another run cuts it short, the spark
   * is hidden or placed. Already settled when no run is under way.
   */
  ended(): Promise<void> {
    if (this.run === null) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** Stop being drawn: the traveller stands nowhere. */
  hide(): void {
    this.run = null;
    this.shown = false;
    this.release();
  }

  /** Stand at `position` without a flight. */
  place(position: Vec3): void {
    [this.at.x, this.at.y, this.at.z] = position;
    this.run = null;
    this.shown = true;
    this.release();
  }

  /**
   * Run from `from` to `to`, arriving at `star` in `seconds`. A run still under way is cut short: its star is
   * returned, it counts as arrived.
   */
  start(from: Vec3, to: Vec3, star: KnowledgeId, seconds = FLIGHT_SECONDS): KnowledgeId | null {
    const cut = this.run?.star ?? null;
    this.run = { from, to, star, seconds: Math.max(seconds, MIN_SECONDS), elapsed: 0 };
    this.shown = true;
    this.release();
    return cut;
  }

  /**
   * The run under way to `asked` arrives at `landed` instead (the knowledge was merged into it); whether
   * one was under way.
   */
  arriveAt(asked: KnowledgeId, landed: KnowledgeId): boolean {
    if (this.run?.star !== asked) return false;
    this.run = { ...this.run, star: landed };
    return true;
  }

  /** Advance by `seconds`; returns the star arrived at in this step, if any. Allocates nothing. */
  update(seconds: number): KnowledgeId | null {
    const run = this.run;
    if (run === null) return null;
    run.elapsed += seconds;
    const t = Math.min(run.elapsed / run.seconds, 1);
    const eased = t * t * (3 - 2 * t);
    this.at.x = run.from[0] + (run.to[0] - run.from[0]) * eased;
    this.at.y = run.from[1] + (run.to[1] - run.from[1]) * eased;
    this.at.z = run.from[2] + (run.to[2] - run.from[2]) * eased;
    if (t < 1) return null;
    this.run = null;
    this.release();
    return run.star;
  }

  private release(): void {
    const waiting = this.waiters;
    if (waiting.length === 0) return;
    this.waiters = [];
    for (const resolve of waiting) resolve();
  }
}
