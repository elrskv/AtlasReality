import { describe, expect, it } from 'vitest';
import { LabelState } from './labelLayout';
import { NameHit, type PlacedLabels } from './labelHit';

interface Name {
  id: number;
  state: number;
  left: number;
  top: number;
  width: number;
  /** Where the star stands; the name is under it. */
  sx: number;
  sy: number;
}

function placed(names: Name[]): PlacedLabels {
  return {
    count: names.length,
    candidateAt: (i) => names[i],
    stateOf: (i) => names[i]?.state ?? LabelState.Hidden,
    leftOf: (i) => names[i]?.left ?? 0,
    topOf: (i) => names[i]?.top ?? 0,
    widthOf: (i) => names[i]?.width ?? 0,
    heightOf: () => 14,
    starXOf: (i) => names[i]?.sx ?? 0,
    starYOf: (i) => names[i]?.sy ?? 0,
  };
}

/** «7» shown at (100, 200) 80×14 under its star at (140, 180); «9» fading at (300, 200). */
const two = (): Name[] => [
  { id: 7, state: LabelState.Shown, left: 100, top: 200, width: 80, sx: 140, sy: 180 },
  { id: 9, state: LabelState.Fading, left: 300, top: 200, width: 80, sx: 340, sy: 180 },
];

/** The first tap turned «7»'s name into the plate: wider and to the right; the star is where it was. */
const plated = (names: Name[], shift = 0): Name[] => [
  { id: 7, state: LabelState.Shown, left: 160 + shift, top: 195, width: 150, sx: 140 + shift, sy: 180 },
  ...names.slice(1),
];

describe('a tap or click on a star name (BUG-016)', () => {
  it('is on the star it names', () => {
    expect(new NameHit().at(placed(two()), 140, 207, null)).toBe(7);
  });

  it('reaches a finger-sized band around a small name (§48: 30 px)', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 194, null)).toBe(7);
    expect(hit.at(placed(two()), 140, 220, null)).toBe(7);
    expect(new NameHit().at(placed(two()), 140, 225, null)).toBeNull();
  });

  it('is not on a name that is fading out, nor beside every name', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 340, 207, null)).toBeNull();
    expect(hit.at(placed(two()), 250, 207, null)).toBeNull();
  });

  it('stays on the named star where its name was, though the plate stands elsewhere: the second tap flies', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 207, null)).toBe(7);
    expect(hit.at(placed(plated(two())), 140, 207, 7)).toBe(7);
  });

  it('wins over a neighbour whose name took the freed place', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 207, null)).toBe(7);
    const names = plated(two());
    names[1] = { id: 9, state: LabelState.Shown, left: 110, top: 200, width: 60, sx: 140, sy: 240 };
    expect(hit.at(placed(names), 140, 207, 7)).toBe(7);
  });

  it('goes with the star when the sky turns: the old screen spot is no longer the star', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 207, null)).toBe(7);
    const turned = plated(two(), 300);
    expect(hit.at(placed(turned), 140, 207, 7)).toBeNull();
    expect(hit.at(placed(turned), 440, 207, 7)).toBe(7);
  });

  it('is forgotten once the star is no longer the one named', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 207, null)).toBe(7);
    expect(hit.at(placed(plated(two())), 140, 207, null)).toBeNull();
    expect(hit.at(placed(plated(two())), 140, 207, 9)).toBeNull();
  });
});
