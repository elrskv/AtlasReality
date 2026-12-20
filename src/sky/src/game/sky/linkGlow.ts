import type { KnowledgeId } from '../core/model';

/** Seconds the light of a way takes to come up, and the same to go out. */
export const GLOW_SECONDS = 0.25;

const NONE = -1;

/**
 * The light of the way under the cursor: one way comes up while the one just left goes out.
 * Two cells, each a knowledge number and a share of light 0-1. The state is numeric fields
 * only, so `advance` allocates nothing. The engine maps the numbers to places in the buffer.
 */
export class LinkGlow {
  /** The way under the cursor, or -1. */
  litId = NONE;
  litK = 0;
  /** The way going out, or -1. */
  fadingId = NONE;
  fadingK = 0;

  /** The cursor is over the way of this knowledge, or over none (`null`). */
  aim(id: KnowledgeId | null): void {
    const target = id ?? NONE;
    if (target === this.litId) return;
    if (target !== NONE && target === this.fadingId) {
      const id0 = this.litId;
      const k0 = this.litK;
      this.litId = this.fadingId;
      this.litK = this.fadingK;
      this.fadingId = id0;
      this.fadingK = k0;
      this.settle();
      return;
    }
    // Two cells: the brighter of the lit and the fading way goes on fading; the dimmer one goes out.
    if (this.litId !== NONE && (this.fadingId === NONE || this.litK >= this.fadingK)) {
      this.fadingId = this.litId;
      this.fadingK = this.litK;
    }
    this.litId = target;
    this.litK = 0;
  }

  /** Moves the shares of light by the time passed. */
  advance(seconds: number): void {
    const step = seconds / GLOW_SECONDS;
    if (this.litId !== NONE) this.litK = Math.min(1, this.litK + step);
    if (this.fadingId !== NONE) this.fadingK = Math.max(0, this.fadingK - step);
    this.settle();
  }

  /** The set of ways changed: a way that is no longer in it goes out at once. */
  keepOnly(present: (id: KnowledgeId) => boolean): void {
    if (this.litId !== NONE && !present(this.litId)) {
      this.litId = NONE;
      this.litK = 0;
    }
    if (this.fadingId !== NONE && !present(this.fadingId)) {
      this.fadingId = NONE;
      this.fadingK = 0;
    }
  }

  private settle(): void {
    if (this.fadingId !== NONE && this.fadingK <= 0) {
      this.fadingId = NONE;
      this.fadingK = 0;
    }
    if (this.litId === NONE) this.litK = 0;
  }
}
