// A star's name is part of the star for a click or tap (BUG-016; spec F001, clarifications 9 and 25: the
// names stand under their stars and a way is flown by pressing it). The name drawn over the sky is what
// the finger sees: a tap on it picks its star, before any star the ray would find under that point. A
// small name reaches a finger-sized band (§48). The first tap on the phone turns the name into the plate,
// which may stand elsewhere: where the name was stays the star's while it is named, so the second tap on
// the same spot flies. Reads the layout as it was last laid; allocates nothing.

import { LabelState } from './labelLayout';
import type { KnowledgeId } from './model';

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
}

export class NameHit {
  /** The star of the name last hit, and that name's box with its finger room. */
  private id: KnowledgeId = NONE;
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;

  /** The star whose shown name is under `x`, `y` (CSS pixels of the sky), or `null`. */
  at(labels: PlacedLabels, x: number, y: number): KnowledgeId | null {
    for (let i = 0; i < labels.count; i++) {
      if (labels.stateOf(i) !== LabelState.Shown) continue;
      const candidate = labels.candidateAt(i);
      if (candidate === undefined || !this.box(labels, i, x, y)) continue;
      this.id = candidate.id;
      return candidate.id;
    }
    if (this.id === NONE || !shown(labels, this.id)) {
      this.id = NONE;
      return null;
    }
    return x >= this.left && x <= this.right && y >= this.top && y <= this.bottom ? this.id : null;
  }

  /** Whether `x`, `y` is in the box of name `i`; a box hit is kept as the place of that star's name. */
  private box(labels: PlacedLabels, i: number, x: number, y: number): boolean {
    const height = labels.heightOf(i);
    const rise = Math.max(0, (LEAST_TARGET - height) / 2);
    const left = labels.leftOf(i) - SIDE_ROOM;
    const top = labels.topOf(i) - rise;
    const right = left + labels.widthOf(i) + 2 * SIDE_ROOM;
    const bottom = top + height + 2 * rise;
    if (x < left || x > right || y < top || y > bottom) return false;
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
    return true;
  }
}

function shown(labels: PlacedLabels, id: KnowledgeId): boolean {
  for (let i = 0; i < labels.count; i++) {
    if (labels.candidateAt(i)?.id === id) return labels.stateOf(i) === LabelState.Shown;
  }
  return false;
}
