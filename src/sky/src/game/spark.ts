// The traveller's spark (game design, section 4: «Где я?»): it stands at the current star and, in a
// flight, runs along the thread to the next one. The engine reads `at` every frame.

import type { MutableVec } from './camera';
import type { KnowledgeId } from './model';
import type { Vec3 } from './vec';

/** How long the spark takes along the thread, seconds. */
export const FLIGHT_SECONDS = 1.4;

interface Run {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly star: KnowledgeId;
  elapsed: number;
}

export class Spark {
  private run: Run | null = null;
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

  /** Stop being drawn: the traveller stands nowhere. */
  hide(): void {
    this.run = null;
    this.shown = false;
  }

  /** Stand at `position` without a flight. */
  place(position: Vec3): void {
    [this.at.x, this.at.y, this.at.z] = position;
    this.run = null;
    this.shown = true;
  }

  /**
   * Run from `from` to `to`, arriving at `star`. A run still under way is cut short: its star is
   * returned, it counts as arrived.
   */
  start(from: Vec3, to: Vec3, star: KnowledgeId): KnowledgeId | null {
    const cut = this.run?.star ?? null;
    this.run = { from, to, star, elapsed: 0 };
    this.shown = true;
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
    const t = Math.min(run.elapsed / FLIGHT_SECONDS, 1);
    const eased = t * t * (3 - 2 * t);
    this.at.x = run.from[0] + (run.to[0] - run.from[0]) * eased;
    this.at.y = run.from[1] + (run.to[1] - run.from[1]) * eased;
    this.at.z = run.from[2] + (run.to[2] - run.from[2]) * eased;
    if (t < 1) return null;
    this.run = null;
    return run.star;
  }
}
