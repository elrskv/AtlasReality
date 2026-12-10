// The stars on the sky, in batches (task T13; frontend standard, «Данные»; §77). A batch is what one
// answer of the service put on the sky — the author's sky, the ways of the current star — and comes and
// goes as a whole. A star shown by two batches is one star: it keeps the place it got first and leaves
// the sky only with the last batch that shows it. The engine redraws when `revision` moves.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeBasics, KnowledgeId, LinkFamily } from './model';
import type { Vec3 } from './vec';

/** A knowledge placed on the sky. */
export interface Star extends KnowledgeBasics {
  readonly position: Vec3;
  /** The author has been here: the star burns. */
  readonly visited: boolean;
  /**
   * The service wrote the author's first visit to this star during this sky (the flight's `firstVisit`): it
   * catches fire on the author's eyes once they are there (spec F001, clarification 22). A star that came
   * burning from the service, or that the author first visited elsewhere, does not.
   */
  readonly kindled?: true;
}

/** A thread between two stars: a way in the colour of its family, or a route step when `family` is null. */
export interface StarThread {
  readonly from: KnowledgeId;
  readonly to: KnowledgeId;
  readonly family: LinkFamily | null;
}

export interface Batch {
  readonly stars: readonly Star[];
  readonly threads: readonly StarThread[];
}

export type BatchId = string;

export class StarStore {
  private readonly batches = new Map<BatchId, Batch>();
  private readonly stars = new Map<KnowledgeId, Star>();
  private readonly counter = signal(0);

  /** Moves whenever what the sky shows changes. */
  readonly revision: ReadonlySignal<number> = this.counter;

  /** Put batch `id` on the sky, replacing what it showed before. Known stars keep their place. */
  put(id: BatchId, batch: Batch): void {
    const kept = batch.stars.map((star) => this.merge(star));
    this.batches.set(id, { stars: kept, threads: batch.threads });
    this.forgetUnshown();
    this.counter.value += 1;
  }

  /** Take batch `id` off the sky; its stars stay while another batch shows them. */
  remove(id: BatchId): void {
    if (!this.batches.delete(id)) return;
    this.forgetUnshown();
    this.counter.value += 1;
  }

  /** The star of knowledge `id`, if the sky shows it. */
  get(id: KnowledgeId): Star | undefined {
    return this.stars.get(id);
  }

  /** Whether batch `batch` shows knowledge `id`. */
  shows(batch: BatchId, id: KnowledgeId): boolean {
    return this.batches.get(batch)?.stars.some((star) => star.id === id) ?? false;
  }

  /** Every star on the sky, once each. */
  all(): readonly Star[] {
    return [...this.stars.values()];
  }

  /** Every thread on the sky whose both ends are shown, once each. */
  threads(): readonly StarThread[] {
    const seen = new Set<string>();
    const result: StarThread[] = [];
    for (const batch of this.batches.values()) {
      for (const thread of batch.threads) {
        const key = `${String(thread.from)}>${String(thread.to)}`;
        if (seen.has(key) || !this.stars.has(thread.from) || !this.stars.has(thread.to)) continue;
        seen.add(key);
        result.push(thread);
      }
    }
    return result;
  }

  /** The author has arrived at `id`: the star burns from now on. */
  kindle(id: KnowledgeId): void {
    const star = this.stars.get(id);
    if (star === undefined || star.visited) return;
    this.stars.set(id, { ...star, visited: true });
    this.counter.value += 1;
  }

  /** The service says the flight to `id` was the author's first visit there: the star will catch fire. */
  firstVisit(id: KnowledgeId): void {
    const star = this.stars.get(id);
    if (star === undefined || star.kindled === true) return;
    this.stars.set(id, { ...star, kindled: true });
    this.counter.value += 1;
  }

  /** The star as it stands now: the place it already has, and burning if it ever burned. */
  private merge(star: Star): Star {
    const known = this.stars.get(star.id);
    const merged: Star =
      known === undefined
        ? star
        : {
            ...star,
            position: known.position,
            visited: known.visited || star.visited,
            ...(known.kindled === true ? { kindled: true } : {}),
          };
    this.stars.set(star.id, merged);
    return merged;
  }

  private forgetUnshown(): void {
    const shown = new Set<KnowledgeId>();
    for (const batch of this.batches.values()) for (const star of batch.stars) shown.add(star.id);
    for (const id of [...this.stars.keys()]) if (!shown.has(id)) this.stars.delete(id);
  }
}
