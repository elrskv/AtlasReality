// The trail drawn on the sky: the stars the author passed in this session and the threads between them.
// Only numbers are kept; the stars are read from the store whenever the batch is put again, so a star
// keeps what the service told about it last (its generality, its area), not what it was on leaving.

import type { KnowledgeId, LinkFamily } from './model';
import type { Star, StarStore, StarThread } from './stars';

const TRAIL_BATCH = 'trail';

export class TrailMarks {
  private readonly ids = new Set<KnowledgeId>();
  private readonly threads: StarThread[] = [];

  constructor(private readonly store: StarStore) {}

  /** The author went from `from` to `to` by a way of `family`; `to` is placed if the sky lacks it. */
  pass(from: KnowledgeId | null, to: Star, family: LinkFamily | null): void {
    this.ids.add(to.id);
    const known = (a: KnowledgeId, b: KnowledgeId): boolean =>
      this.threads.some((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a));
    if (from !== null && from !== to.id && !known(from, to.id))
      this.threads.push({ from, to: to.id, family });
    this.put(to);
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

  private put(to: Star): void {
    const stars = [...this.ids].flatMap((id) => {
      const star = id === to.id ? (this.store.get(id) ?? to) : this.store.get(id);
      return star === undefined ? [] : [star];
    });
    this.store.put(TRAIL_BATCH, { stars, threads: [...this.threads] });
  }
}
