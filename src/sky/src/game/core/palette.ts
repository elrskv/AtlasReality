// The colour of each link family (game design, section 6). The sky paints threads with it and the
// windows paint the links of a card with it, so it lives in `game`, the layer both may import.

import type { LinkFamily } from './model';

/** An RGB triple in linear space; values above 1 glow. */
export type Rgb = readonly [number, number, number];

/** Thread colour per link family: one colour per family. */
export const FAMILY_COLOURS: Readonly<Record<LinkFamily, Rgb>> = {
  structure: [0.45, 0.75, 1.0],
  cause: [1.0, 0.55, 0.35],
  explanation: [0.95, 0.9, 0.55],
  history: [0.85, 0.6, 1.0],
  application: [0.45, 1.0, 0.7],
  kinship_dispute: [1.0, 0.5, 0.8],
};

const encode = (linear: number): number => {
  const c = Math.min(Math.max(linear, 0), 1);
  const encoded = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
};

/** `colour` as a CSS `rgb()` value: the display wants sRGB, the palette is linear and may exceed 1. */
export function cssColour(colour: Rgb): string {
  return `rgb(${String(encode(colour[0]))} ${String(encode(colour[1]))} ${String(encode(colour[2]))})`;
}
