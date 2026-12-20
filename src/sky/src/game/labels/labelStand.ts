// Where one label would stand next to its star, and where the plate of the star under the cursor goes when
// beside its star it would run into the label of the current star (spec F001, clarification 25). It works
// on the typed arrays of `LabelLayout` in place and creates nothing in a frame (frontend standard, section 2).

import { boxMeets } from './labelBox';
import { clampLabel } from './labels';
import { LabelKind } from './starLabels';

/** The gap kept between two labels, CSS pixels, the same for all (clarification 25). */
export const LABEL_GAP = 4;
/** Between a star and its label, and between a star under the cursor and its plate, CSS pixels. */
const BELOW_GAP = 6;
const BESIDE_GAP = 18;

/** The arrays of the layout this reads and writes: one slot per label. */
export interface StandArrays {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly radius: Float64Array;
  readonly width: Float64Array;
  readonly height: Float64Array;
  readonly left: Float64Array;
  readonly top: Float64Array;
}

/** The screen the label is kept inside. */
export interface StandViewport {
  readonly width: number;
  readonly height: number;
}

export class LabelStand {
  /** The label of the current star this frame; set by {@link liftOffCurrent} before its places are tried. */
  private readonly current: { left: number; top: number; width: number; height: number } = {
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  };

  constructor(private readonly a: StandArrays) {}

  /** Where the label would stand: below its star, or beside it for a plate; kept on the screen. */
  stand(i: number, kind: number, viewport: StandViewport): void {
    const w = this.a.width[i] ?? 0;
    const h = this.a.height[i] ?? 0;
    const x = this.a.x[i] ?? 0;
    const y = this.a.y[i] ?? 0;
    const beside = kind === LabelKind.Named;
    const centreX = beside ? x + BESIDE_GAP + w / 2 : x;
    const centreY = beside ? y + BESIDE_GAP + h / 2 : y + (this.a.radius[i] ?? 0) + BELOW_GAP + h / 2;
    this.a.left[i] = Math.round(clampLabel(centreX, w, viewport.width));
    this.a.top[i] = Math.round(clampLabel(centreY, h, viewport.height));
  }

  /**
   * The plate `i` of the star under the cursor is always placed; if where it stands would meet the label `c`
   * of the current star, it takes the first place that does not: over its own star, beside it on the left or
   * the right, below the current label, above it. All are kept on the screen and checked again after the clamp.
   * When none is clear, the plate stays over its star.
   */
  liftOffCurrent(i: number, c: number, viewport: StandViewport): void {
    if (c < 0 || c === i) return;
    const a = this.a;
    this.current.left = a.left[c] ?? 0;
    this.current.top = a.top[c] ?? 0;
    this.current.width = a.width[c] ?? 0;
    this.current.height = a.height[c] ?? 0;
    if (this.clearAt(i, a.left[i] ?? 0, a.top[i] ?? 0)) return;
    const w = a.width[i] ?? 0;
    const h = a.height[i] ?? 0;
    const x = a.x[i] ?? 0;
    const y = a.y[i] ?? 0;
    const over = y - (a.radius[i] ?? 0) - BELOW_GAP - h / 2;
    const cx = this.current.left + this.current.width / 2;
    const under = this.current.top + this.current.height + LABEL_GAP + h / 2;
    const above = this.current.top - LABEL_GAP - h / 2;
    const toLeft = x - BESIDE_GAP - w / 2;
    const toRight = x + BESIDE_GAP + w / 2;
    const clearOf =
      this.take(i, x, over, viewport) ||
      this.take(i, toLeft, y, viewport) ||
      this.take(i, toRight, y, viewport) ||
      this.take(i, cx, under, viewport) ||
      this.take(i, cx, above, viewport);
    if (!clearOf) this.put(i, x, over, viewport);
  }

  /** Puts label `i` where `centreX`, `centreY` would centre it, kept on the screen, if that is clear. */
  private take(i: number, centreX: number, centreY: number, viewport: StandViewport): boolean {
    const w = this.a.width[i] ?? 0;
    const h = this.a.height[i] ?? 0;
    const left = Math.round(clampLabel(centreX, w, viewport.width));
    const top = Math.round(clampLabel(centreY, h, viewport.height));
    if (!this.clearAt(i, left, top)) return false;
    this.a.left[i] = left;
    this.a.top[i] = top;
    return true;
  }

  private put(i: number, centreX: number, centreY: number, viewport: StandViewport): void {
    this.a.left[i] = Math.round(clampLabel(centreX, this.a.width[i] ?? 0, viewport.width));
    this.a.top[i] = Math.round(clampLabel(centreY, this.a.height[i] ?? 0, viewport.height));
  }

  /** Whether label `i` at `left`, `top` keeps `LABEL_GAP` from the label of the current star. */
  private clearAt(i: number, left: number, top: number): boolean {
    return !boxMeets(this.current, left, top, this.a.width[i] ?? 0, this.a.height[i] ?? 0, LABEL_GAP);
  }
}
