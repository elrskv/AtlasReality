// When the stars and threads of an answer come out of the fog (F001 1.4, clarification 27; plan «Правки по
// слепой проверке», 9-10). The director works the moments out once, when the constellation is laid, and gives
// them here; the engine writes them into the stars' and the ribbons' buffers and the shaders do the rest from
// the sky's clock. Nothing is computed per frame, and the buffers are rewritten only when `revision` moves:
// at the laying and at the end. Pure numbers, no three.js.

import type { KnowledgeId } from '../../game/core/model';

/** The moment of a star or thread that does not emerge: so long ago that it is long since whole. */
export const NO_EMERGE = -1e4;
/** Seconds a star takes to fade and grow in, and a thread to run out from its first end to its second. */
export const STAR_EMERGE_SECONDS = 0.45;
export const THREAD_EMERGE_SECONDS = 0.45;

/** Moments of one answer, in seconds from the moment `schedule` is called (the sky's clock moves on). */
export interface EmergencePlan {
  readonly stars: readonly { readonly id: KnowledgeId; readonly after: number }[];
  /** A new thread of the route, by its two ends (the order does not matter). */
  readonly threads: readonly {
    readonly from: KnowledgeId;
    readonly to: KnowledgeId;
    readonly after: number;
  }[];
}

/** What the stars' buffers ask for each star. */
export interface StarTimes {
  starAt(id: KnowledgeId): number;
}

/** What the ribbons' buffers ask for each route link. */
export interface ThreadTimes {
  threadAt(from: KnowledgeId, to: KnowledgeId): number;
}

/** A pair by its two ends, whichever way round. */
const pairKey = (a: KnowledgeId, b: KnowledgeId): string =>
  a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;

export class EmergenceBook implements StarTimes, ThreadTimes {
  /** The sky's clock, seconds; moves with the frame (`advance`). */
  now = 0;
  private counter = 0;
  /** The last moment anything is still coming out, by the sky's clock; the book empties itself after it. */
  private end = NO_EMERGE;
  private readonly stars = new Map<KnowledgeId, number>();
  private readonly threads = new Map<string, number>();

  /** Moves when the moments change: the buffers are written again then and not otherwise. */
  get revision(): number {
    return this.counter;
  }

  /** Whether something waits to come out or is coming out now. */
  get pending(): boolean {
    return this.stars.size + this.threads.size > 0;
  }

  /** Lay the moments of an answer, replacing the ones before: those were still running, and are whole now. */
  schedule(plan: EmergencePlan): void {
    this.stars.clear();
    this.threads.clear();
    this.end = NO_EMERGE;
    for (const star of plan.stars) this.stars.set(star.id, this.moment(star.after, STAR_EMERGE_SECONDS));
    for (const thread of plan.threads) {
      this.threads.set(pairKey(thread.from, thread.to), this.moment(thread.after, THREAD_EMERGE_SECONDS));
    }
    this.counter += 1;
  }

  /** Everything is whole now (a skip, or no answer): the stars and threads show at once. */
  clear(): void {
    if (!this.pending) return;
    this.stars.clear();
    this.threads.clear();
    this.end = NO_EMERGE;
    this.counter += 1;
  }

  /** The sky's clock ticks on; once the last star and thread are whole, the book empties itself. */
  advance(seconds: number): void {
    this.now += seconds;
    if (this.pending && this.now >= this.end) this.clear();
  }

  /** The moment star `id` begins to come out; `NO_EMERGE` for one that does not. */
  starAt(id: KnowledgeId): number {
    return this.stars.get(id) ?? NO_EMERGE;
  }

  /** The moment the thread between `from` and `to` begins to come out; `NO_EMERGE` for one that does not. */
  threadAt(from: KnowledgeId, to: KnowledgeId): number {
    return this.threads.get(pairKey(from, to)) ?? NO_EMERGE;
  }

  private moment(after: number, seconds: number): number {
    const at = this.now + Math.max(after, 0);
    this.end = Math.max(this.end, at + seconds);
    return at;
  }
}
