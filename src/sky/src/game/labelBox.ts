// A box of a label on the screen, CSS pixels from the canvas's top left.

export interface LabelBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Whether `box` and the box at `left`, `top` of `width` by `height` are less than `gap` apart on both axes:
 * they run into each other. Scalars for the second box, so that a frame builds nothing to ask it.
 */
export function boxMeets(
  box: LabelBox,
  left: number,
  top: number,
  width: number,
  height: number,
  gap: number,
): boolean {
  return (
    box.left < left + width + gap &&
    left < box.left + box.width + gap &&
    box.top < top + height + gap &&
    top < box.top + box.height + gap
  );
}
