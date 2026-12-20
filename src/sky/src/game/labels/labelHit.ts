// A star's name is part of the star for a click or tap (BUG-016; spec F001, clarifications 9 and 25: the
// names stand under their stars and a way is flown by pressing it). The name drawn over the sky is what
// the finger sees: a tap on it picks its star, before any star the ray would find under that point. A
// small name reaches a finger-sized band (§48). The first tap on the phone names the star and turns its
// name into the plate, which may stand elsewhere: while that star is the one named, the place its name had
// beside it stays the star's, so a double tap on the same spot flies to it (§175). That place is kept beside the star,
// not on the screen: it goes where the star goes when the sky turns. Allocates nothing.

import { LabelState } from './labelLayout';
import type { KnowledgeId } from '../core/model';

/** The least height a name answers a tap over, CSS pixels (§48, as the stars' least target). */
const LEAST_TARGET = 30;
/** Room on the sides of a name that still counts as it. */
const SIDE_ROOM = 4;
const NONE = -1;

/** What the layout tells of the names it placed (`LabelLayout` is such a view). */
export interface PlacedLabels {
  readonly count: number;
  candidateAt(i: number): { readonly id: KnowledgeId } | undefined;
  stateOf(i: number): number;
  leftOf(i: number): number;
  topOf(i: number): number;
  widthOf(i: number): number;
  heightOf(i: number): number;
  /** Where the star of name `i` stands on the screen. */
  starXOf(i: number): number;
  starYOf(i: number): number;
}

export class NameHit {
  /** The star of the name last hit, and that name's box (with its finger room) from the star's point. */
  private id: KnowledgeId = NONE;
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;

  /**
   * The star whose name is under `x`, `y` (CSS pixels of the sky), or `null`. `named` is the star named
   * now (the cursor's, or the first tap's): only its name's old place still answers for it.
   */
  at(labels: PlacedLabels, x: number, y: number, named: KnowledgeId | null): KnowledgeId | null {
    if (named !== null && named === this.id) {
      const i = indexOf(labels, named);
      if (i !== NONE && labels.stateOf(i) === LabelState.Shown) {
        const dx = x - labels.starXOf(i);
        const dy = y - labels.starYOf(i);
        if (dx >= this.left && dx <= this.right && dy >= this.top && dy <= this.bottom) return named;
      }
    }
    for (let i = 0; i < labels.count; i++) {
      if (labels.stateOf(i) !== LabelState.Shown) continue;
      const candidate = labels.candidateAt(i);
      if (candidate !== undefined && this.hits(labels, i, x, y)) {
        this.id = candidate.id;
        return candidate.id;
      }
    }
    return null;
  }

  /** Whether `x`, `y` is in the box of name `i`; a box hit is kept, from its star's point. */
  private hits(labels: PlacedLabels, i: number, x: number, y: number): boolean {
    const height = labels.heightOf(i);
    const rise = Math.max(0, (LEAST_TARGET - height) / 2);
    const left = labels.leftOf(i) - SIDE_ROOM;
    const top = labels.topOf(i) - rise;
    const right = left + labels.widthOf(i) + 2 * SIDE_ROOM;
    const bottom = top + height + 2 * rise;
    if (x < left || x > right || y < top || y > bottom) return false;
    const sx = labels.starXOf(i);
    const sy = labels.starYOf(i);
    this.left = left - sx;
    this.top = top - sy;
    this.right = right - sx;
    this.bottom = bottom - sy;
    return true;
  }
}

function indexOf(labels: PlacedLabels, id: KnowledgeId): number {
  for (let i = 0; i < labels.count; i++) if (labels.candidateAt(i)?.id === id) return i;
  return NONE;
}
