// The size the sky is drawn at. A minimised window leaves the canvas with no size: the frame then keeps the
// size it had, so the camera's aspect does not jump to 1 and back, which re-framed the star the author
// stood at and flew the camera in again (BUG-014). And the sizes of the two layers of the simple tier's frame
// (spec F001 1.4, clarification 28): the stars' layer at the device's density, the gas's at 1.25.

import type { TierLook } from '../core/look';

export function drawnSize(width: number, height: number): { width: number; height: number } | null {
  return width > 0 && height > 0 ? { width, height } : null;
}

/** One layer's drawing buffer: its pixel ratio and its size in pixels. */
export interface LayerSize {
  readonly ratio: number;
  readonly width: number;
  readonly height: number;
}

/** The main canvas (the stars' layer, or the whole frame) and the back layer's target (`null` without one). */
export interface LayerSizes {
  readonly front: LayerSize;
  readonly back: LayerSize | null;
}

/** What each layer is called on the meter's panel: the whole frame, or the layers of the simple tier. */
export interface LayerReadout extends LayerSize {
  readonly name: 'frame' | 'stars' | 'gas';
}

type LayerLook = Pick<TierLook, 'maxPixelRatio' | 'layered' | 'backPixelRatio'>;

/**
 * The buffers of a canvas `width` × `height` CSS pixels on a screen of `devicePixelRatio`. The main canvas is
 * drawn at the device's density up to `maxPixelRatio` (the canvas's buffer is the pixels `floor`ed, as
 * three.js sets it); the back layer, when the tier has one, at `backPixelRatio`, never above the main one:
 * a screen of density 1 gets no larger gas than stars.
 */
export function layerSizes(
  width: number,
  height: number,
  devicePixelRatio: number,
  look: LayerLook,
): LayerSizes {
  const ratio = Math.min(devicePixelRatio, look.maxPixelRatio);
  const front = { ratio, width: Math.floor(width * ratio), height: Math.floor(height * ratio) };
  if (!look.layered) return { front, back: null };
  const backRatio = Math.min(ratio, look.backPixelRatio);
  return {
    front,
    back: {
      ratio: backRatio,
      width: Math.max(Math.round(width * backRatio), 1),
      height: Math.max(Math.round(height * backRatio), 1),
    },
  };
}

/** The layers in the order the panel lists them, each with its buffer size and density. */
export function layerReadout(sizes: LayerSizes): readonly LayerReadout[] {
  if (sizes.back === null) return [{ name: 'frame', ...sizes.front }];
  return [
    { name: 'stars', ...sizes.front },
    { name: 'gas', ...sizes.back },
  ];
}
