// The stars on the sky, in batches (task T13; frontend standard, «Данные»; §77). A batch is what one
// answer of the service put on the sky — the author's sky, the ways of the current star — and comes and
// goes as a whole. A star shown by two batches is one star: it keeps the place it got first and leaves
// the sky only with the last batch that shows it. The engine redraws when `revision` moves.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { Arrival, KnowledgeBasics, KnowledgeId, LinkFamily } from '../core/model';
import type { Result } from '../core/result';
import type { Vec3 } from '../core/vec';

/** A knowledge placed on the sky. */
export interface Star extends KnowledgeBasics {
  readonly position: Vec3;
  /** The author has been here: the star burns. */
  readonly visited: boolean;
  /**
   * Its generality is a stand-in: a way star whose own knowledge the sky has not loaded (a way carries no
   * generality). Its link stays neutral until it is loaded (§143); a loaded generality is never replaced by one.
   */
  readonly guessed?: true;
  /**
   * The service wrote the author's first visit to this star during this sky (the flight's `firstVisit`): it
   * catches fire on the author's eyes once they are there (spec F001, clarification 22). A star that came
   * burning from the service, or that the author first visited elsewhere, does not.
   */
  readonly kindled?: true;
  /**
   * How many flights to this star, not burning before, wait for the service's answer: the star stays dim
   * until the last says whether this was the first visit, so a late answer cannot set a burning star alight
   * again.
   */
  readonly awaiting?: number;
  /**
   * The veil was lifted from this star while an answer showed itself (`StarStore.unveil`): the engine lets it
   * come out of the fog from that moment (spec F001, clarification 27). A star never veiled does not carry it.
   */
  readonly emerged?: true;
}

/** Whether `star` is drawn burning: the author has been there and no flight to it waits for its answer. */
export const burns = (star: Star): boolean => star.visited && star.awaiting === undefined;

/** `star` with the loaded generality and large area of `from` in place of its stand-ins (§143). */
export function withLoaded(star: Star, from: KnowledgeBasics): Star {
  const result: { -readonly [K in keyof Star]: Star[K] } = {
    ...star,
    generality: from.generality,
    largeArea: from.largeArea,
  };
  delete result.guessed;
  return result;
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
  /** Stars hidden until the fog of an answer reaches them; may name a star the sky does not show yet. */
  private readonly veiled = new Set<KnowledgeId>();
  private readonly concealed = new Set<KnowledgeId>();
  private readonly counter = signal(0);

  /** Moves whenever what the sky shows changes. */
  readonly revision: ReadonlySignal<number> = this.counter;
  private readonly concealing = signal(0);
  /** Moves when a star is lifted concealed and at each star the fog passes: no buffer is rewritten for it. */
  readonly concealment: ReadonlySignal<number> = this.concealing;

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

  /** The star of knowledge `id`, if the sky shows it; a veiled star too (the camera needs its place). */
  get(id: KnowledgeId): Star | undefined {
    return this.stars.get(id);
  }

  /**
   * Hide the stars `ids` (and the threads that end at them) from `all()` and `threads()` until `unveil`.
   * The stars may be put on the sky after this. Who is hidden is `veiledStars`' business, not the store's.
   */
  veil(ids: readonly KnowledgeId[]): void {
    const before = this.veiled.size;
    for (const id of ids) this.veiled.add(id);
    if (this.veiled.size !== before) this.counter.value += 1;
  }

  /** The fog reached `id`: the star and its threads show, and the star is marked `emerged`. */
  unveil(id: KnowledgeId): void {
    if (!this.veiled.delete(id)) return;
    const star = this.stars.get(id);
    if (star !== undefined) this.stars.set(id, { ...star, emerged: true });
    this.counter.value += 1;
  }

  /**
   * The veil is lifted from `ids` once, for drawing: the stars and their threads show in one change of the
   * revision, and the engine's own moments (`EmergenceBook`) keep them out of the fog until their time. With
   * `conceal` they stay hidden from the labels and the picking, with no change of revision, until `settle`.
   */
  lift(ids: readonly KnowledgeId[], conceal: boolean): void {
    let changed = false;
    for (const id of ids) {
      if (!this.veiled.delete(id)) continue;
      const star = this.stars.get(id);
      if (star !== undefined) this.stars.set(id, { ...star, emerged: true });
      if (conceal) this.concealed.add(id);
      changed = true;
    }
    if (changed) this.counter.value += 1;
    if (changed && conceal) this.concealing.value += 1;
  }

  /**
   * The fog has passed `id`: it is no longer concealed. The revision moves once, for the last of them; the
   * concealment signal at every star, for the labels, which follow the fog.
   */
  settle(id: KnowledgeId): void {
    if (!this.concealed.delete(id)) return;
    this.concealing.value += 1;
    if (this.concealed.size === 0) this.counter.value += 1;
  }

  /** The sky does not show this star now: veiled, or lifted and not passed by the fog yet. Not to be named or picked. */
  isHidden(id: KnowledgeId): boolean {
    return this.veiled.has(id) || this.concealed.has(id);
  }

  /** The star is lifted but the fog has not passed it yet: no label, no pick. */
  isConcealed(id: KnowledgeId): boolean {
    return this.concealed.has(id);
  }

  /** The stars out of the fog's reach now: veiled, or lifted and not yet passed by the fog. */
  veiledIds(): readonly KnowledgeId[] {
    return [...this.veiled, ...this.concealed];
  }

  /** Whether the star of `id` is hidden by the veil. */
  isVeiled(id: KnowledgeId): boolean {
    return this.veiled.has(id);
  }

  /** Whether batch `batch` shows knowledge `id`. */
  shows(batch: BatchId, id: KnowledgeId): boolean {
    return this.batches.get(batch)?.stars.some((star) => star.id === id) ?? false;
  }

  /** Every star on the sky, once each; the veiled ones are left out. */
  all(): readonly Star[] {
    return [...this.stars.values()].filter((star) => !this.veiled.has(star.id));
  }

  /** Every thread on the sky whose both ends are shown and not veiled, once each; `except` — a batch left out. */
  threads(except?: BatchId): readonly StarThread[] {
    const seen = new Set<string>();
    const result: StarThread[] = [];
    for (const [id, batch] of this.batches) {
      if (id === except) continue;
      for (const thread of batch.threads) {
        const key = `${String(thread.from)}>${String(thread.to)}`;
        if (seen.has(key) || !this.isDrawn(thread.from) || !this.isDrawn(thread.to)) continue;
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

  /** The service has no visit of the author at `id` (a flight arrived there that was never written): dim again. */
  unvisit(id: KnowledgeId): void {
    const star = this.stars.get(id);
    // A flight to it that waits for its answer will say whether the visit is written.
    if (star?.visited !== true || star.awaiting !== undefined) return;
    const dim: { -readonly [K in keyof Star]: Star[K] } = { ...star, visited: false };
    delete dim.kindled;
    this.stars.set(id, dim);
    this.counter.value += 1;
  }

  /** A flight to `id` has begun: a star not yet visited waits dim for the service's answer. */
  expectVisit(id: KnowledgeId): void {
    const star = this.stars.get(id);
    if (star === undefined || burns(star)) return;
    this.stars.set(id, { ...star, awaiting: (star.awaiting ?? 0) + 1 });
    this.counter.value += 1;
  }

  /**
   * The service answered the flight to `id`: `first` — it wrote the author's first visit there, and the star
   * catches fire once they are there; otherwise (visited elsewhere, or the flight not written) it just burns.
   */
  answered(id: KnowledgeId, first: boolean): void {
    const star = this.stars.get(id);
    if (star === undefined) return;
    const { awaiting, ...answer } = star;
    if (awaiting === undefined && (!first || star.kindled === true)) return;
    // Each flight waits for its own answer: the star stays dim until the last one queued is answered.
    const left = (awaiting ?? 1) - 1;
    const waiting = left > 0 ? { ...answer, awaiting: left } : answer;
    this.stars.set(id, first ? { ...waiting, kindled: true } : waiting);
    this.counter.value += 1;
  }

  /** The service wrote the author's first visit to `id` by a flight to another star: it will catch fire. */
  markFirst(id: KnowledgeId): void {
    const star = this.stars.get(id);
    if (star === undefined || star.kindled === true) return;
    this.stars.set(id, { ...star, kindled: true });
    this.counter.value += 1;
  }

  /** The star as it stands now: the place it already has, and burning if it ever burned. */
  private merge(incoming: Star): Star {
    const known = this.stars.get(incoming.id);
    // A stand-in generality never replaces a loaded one.
    const keepLoaded = incoming.guessed === true && known !== undefined && known.guessed !== true;
    const star = keepLoaded ? withLoaded(incoming, known) : incoming;
    const merged: Star =
      known === undefined
        ? star
        : {
            ...star,
            position: known.position,
            visited: known.visited || star.visited,
            ...(known.kindled === true ? { kindled: true } : {}),
            ...(known.emerged === true ? { emerged: true } : {}),
            ...(known.awaiting === undefined ? {} : { awaiting: known.awaiting }),
          };
    this.stars.set(star.id, merged);
    return merged;
  }

  private isDrawn(id: KnowledgeId): boolean {
    return this.stars.has(id) && !this.veiled.has(id);
  }

  private forgetUnshown(): void {
    const shown = new Set<KnowledgeId>();
    for (const batch of this.batches.values()) for (const star of batch.stars) shown.add(star.id);
    for (const id of [...this.stars.keys()]) if (!shown.has(id)) this.stars.delete(id);
  }
}

/**
 * What the answer to the flight to `id` does to its star, which waited dim since the flight began
 * (`StarStore.expectVisit`): it burns — catching fire on the author's eyes when the service wrote their first
 * visit now, not when it was written elsewhere before or the flight was not written at all.
 */
export const settleVisit =
  (store: StarStore, id: KnowledgeId) =>
  (result: Result<Arrival>): Result<Arrival> => {
    const first = result.ok && result.value.firstVisit;
    const landed = result.ok ? result.value.knowledge.star.id : id;
    // A knowledge merged into another: this flight's wait ends at the asked star, which does not catch fire;
    // the service wrote the visit to the one landed on (made by TrailMarks.renameTo when the sky lacks it).
    store.answered(id, first && landed === id);
    if (first && landed !== id) store.markFirst(landed);
    return result;
  };
