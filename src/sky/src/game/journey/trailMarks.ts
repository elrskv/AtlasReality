// The trail drawn on the sky: the stars the author passed in this session and the threads between them.
// Only numbers are kept; the stars are read from the store whenever the batch is put again, so a star
// keeps what the service told about it last (its generality, its area), not what it was on leaving.

import type { KnowledgeId, KnowledgeView, LinkFamily } from '../core/model';
import type { Spark } from '../camera/spark';
import type { Star, StarStore, StarThread } from '../sky/stars';

const TRAIL_BATCH = 'trail';

export class TrailMarks {
  private readonly ids = new Set<KnowledgeId>();
  private readonly threads: StarThread[] = [];

  constructor(
    private readonly store: StarStore,
    private readonly spark: Spark,
  ) {}

  /**
   * The author went from `from` to `to` by a way of `family`; `to` is placed if the sky lacks it. Whether a
   * new thread was drawn.
   */
  pass(from: KnowledgeId | null, to: Star, family: LinkFamily | null): boolean {
    this.ids.add(to.id);
    const known = (a: KnowledgeId, b: KnowledgeId): boolean =>
      this.threads.some((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a));
    const drawn = from !== null && from !== to.id && !known(from, to.id);
    if (drawn) this.threads.push({ from, to: to.id, family });
    this.put(to);
    return drawn;
  }

  /** The thread `pass` drew from `from` to `to` goes: the service refused that flight. */
  unpass(from: KnowledgeId | null, to: KnowledgeId): void {
    const at = this.threads.findIndex((t) => t.from === from && t.to === to);
    if (at < 0) return;
    this.threads.splice(at, 1);
    this.put(null);
  }

  /** The star `from` turned out to be `to` (a merged knowledge): the trail passes `to` instead. */
  rename(from: KnowledgeId, to: Star): void {
    this.ids.delete(from);
    this.ids.add(to.id);
    const swap = (id: KnowledgeId): KnowledgeId => (id === from ? to.id : id);
    const renamed = this.threads
      .map((t) => ({ ...t, from: swap(t.from), to: swap(t.to) }))
      .filter((t) => t.from !== t.to);
    this.threads.splice(0, this.threads.length, ...renamed);
    this.put(to);
  }

  /**
   * The service landed the author on another knowledge than `asked` (it was merged into that one, B001):
   * one flight was written, so the trail passes the knowledge landed on — its star when the sky has it,
   * else a star where `asked` stands, catching fire when `firstVisit` (the service wrote the visit to it).
   * Returns that star.
   */
  renameTo(asked: Star, view: KnowledgeView, firstVisit: boolean): Star {
    // A new star takes only the place of the asked one: flights still waiting wait at the asked star.
    const made: Star = { ...view.star, position: asked.position, visited: false };
    const landed = this.store.get(view.star.id) ?? (firstVisit ? { ...made, kindled: true } : made);
    this.rename(asked.id, landed);
    // A spark still flying to the asked star lands on this one, which burns on arrival (and catches fire
    // then); otherwise the author was there, whichever flight is the latest now.
    if (!this.spark.arriveAt(asked.id, landed.id)) this.store.kindle(landed.id);
    return this.store.get(landed.id) ?? landed;
  }

  /** The flight to `id` was refused: it is no part of the trail, and the thread to it is gone. */
  forget(id: KnowledgeId): void {
    this.ids.delete(id);
    const kept = this.threads.filter((t) => t.from !== id && t.to !== id);
    this.threads.splice(0, this.threads.length, ...kept);
    this.put(null);
  }

  private put(to: Star | null): void {
    const stars = [...this.ids].flatMap((id) => {
      const star = to !== null && id === to.id ? (this.store.get(id) ?? to) : this.store.get(id);
      return star === undefined ? [] : [star];
    });
    this.store.put(TRAIL_BATCH, { stars, threads: [...this.threads] });
  }
}
