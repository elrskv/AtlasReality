// The colour of a knowledge star by its generality (game design, section 7; probe 015). No three.js here:
// the star's instances (`knowledgeStars.ts`), the hero star and the link ribbons (`ribbonBuffers.ts`) all
// take their colour from this one place, so a way is drawn the colour of the star it leads to (§139).

import { KNOWLEDGE_STAR, STAR_TEMPERATURE, type Rgb } from './look';

/** Generality as a share of the most general, 0–1, on a log scale (more knowledge is particular). */
export function generalityShare(generality: number): number {
  return Math.min(Math.log1p(Math.max(generality, 0)) / Math.log1p(KNOWLEDGE_STAR.generalityForMax), 1);
}

/** The colour of a star of `share` generality: orange → warm white → blue. */
export function temperature(share: number): Rgb {
  const { particular, middle, general } = STAR_TEMPERATURE;
  const [from, to, t] = share < 0.5 ? [particular, middle, share * 2] : [middle, general, share * 2 - 1];
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

/** The colour of a star of `generality`: orange → warm white → blue. */
export function starColour(generality: number): Rgb {
  return temperature(generalityShare(generality));
}
