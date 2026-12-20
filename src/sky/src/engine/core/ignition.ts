// A star catching fire (spec F001, clarification 22): variant B′ of probe 025 — a warm white flash that
// halves in 0.09 s, a ring running out through the halo, the star burning by 0.45 s. The knowledge stars and
// the close-up of the star the author stands at play it alike, from one book of moments, so the star does
// not catch fire twice when the close-up takes over from its instance.

import { exp, float, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { KnowledgeId } from '../../game/core/model';
import { burns, type Star } from '../../game/sky/stars';

const FLASH_DECAY = 8;
/** What the flash adds to the brightness of the surface, of the halo and of the rays, at its height. */
export const FLASH_SURFACE = 1.1;
export const FLASH_HALO = 0.5;
export const FLASH_RAYS = 0.6;
export const FLASH_COLOUR = [1, 0.85, 0.7] as const;
const BURN_FROM = 0.05;
const BURN_BY = 0.45;
const RING_DECAY = 1.6;
/** The ring: where it starts and how far it runs (share of the halo's half-size), how wide, how bright. */
export const RING_RUN = 0.8;
export const RING_WIDTH = 0.035;
export const RING_GAIN = 1.4;
/** The reveal start of a star that does not catch fire: so long ago that every term of it has died out. */
export const NO_REVEAL = -1e4;

/** Where a star is in catching fire: burning 0–1, the flash and the ring (both fade to 0). */
export interface Catching {
  readonly burn: Node<'float'>;
  readonly flash: Node<'float'>;
  readonly ring: Node<'float'>;
}

/**
 * The reveal of a star at sky time `now` that began at `revealAt` (NO_REVEAL: it did not); `burning` is 1 for
 * a visited star, 0 for one not yet visited. A star that burns without catching fire is simply burning.
 */
export function catching(now: Node<'float'>, burning: Node<'float'>, revealAt: Node<'float'>): Catching {
  const p = now.sub(revealAt);
  const after = p.greaterThan(0).select(float(1), float(0)).mul(burning);
  return {
    burn: smoothstep(BURN_FROM, BURN_BY, p).mul(burning),
    flash: exp(p.mul(-FLASH_DECAY)).mul(after),
    ring: exp(p.mul(-RING_DECAY)).mul(after),
  };
}

/**
 * When each star kindled on the author's eyes began to catch fire, by the sky's clock (the stars' and the
 * close-up's `elapsed`, advanced together by the engine).
 */
export class RevealBook {
  private readonly starts = new Map<KnowledgeId, number>();
  now = 0;

  /**
   * The moment `star` began to catch fire: stamped now the first time it is seen both burning (the author is
   * there and the service has answered) and kindled (the answer was a first visit).
   */
  startOf(star: Star): number {
    let start = this.starts.get(star.id);
    if (start === undefined && star.kindled === true && burns(star)) {
      start = this.now;
      this.starts.set(star.id, start);
    }
    return start ?? NO_REVEAL;
  }
}
