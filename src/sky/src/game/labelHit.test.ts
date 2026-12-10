import { describe, expect, it } from 'vitest';
import { LabelState } from './labelLayout';
import { NameHit, type PlacedLabels } from './labelHit';

interface Name {
  id: number;
  state: number;
  left: number;
  top: number;
  width: number;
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
  };
}

/** «7» shown at (100, 200) 80×14, «9» fading at (300, 200). */
const two = (): Name[] => [
  { id: 7, state: LabelState.Shown, left: 100, top: 200, width: 80 },
  { id: 9, state: LabelState.Fading, left: 300, top: 200, width: 80 },
];

describe('a tap or click on a star name (BUG-016)', () => {
  it('is on the star it names', () => {
    expect(new NameHit().at(placed(two()), 140, 207)).toBe(7);
  });

  it('reaches a finger-sized band around a small name (§48: 30 px)', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 140, 194)).toBe(7);
    expect(hit.at(placed(two()), 140, 220)).toBe(7);
    expect(new NameHit().at(placed(two()), 140, 225)).toBeNull();
  });

  it('is not on a name that is fading out, nor beside every name', () => {
    const hit = new NameHit();
    expect(hit.at(placed(two()), 340, 207)).toBeNull();
    expect(hit.at(placed(two()), 250, 207)).toBeNull();
  });

  it('stays on the star where its name was while the star is named by its plate elsewhere: the second tap flies', () => {
    const hit = new NameHit();
    const names = two();
    expect(hit.at(placed(names), 140, 207)).toBe(7);
    // The first tap named the star: its name became the plate, wider and to the right.
    names[0] = { id: 7, state: LabelState.Shown, left: 160, top: 195, width: 150 };
    expect(hit.at(placed(names), 140, 207)).toBe(7);
  });

  it('forgets the old place once the star is no longer named', () => {
    const hit = new NameHit();
    const names = two();
    expect(hit.at(placed(names), 140, 207)).toBe(7);
    names[0] = { id: 7, state: LabelState.Fading, left: 160, top: 195, width: 150 };
    expect(hit.at(placed(names), 140, 207)).toBeNull();
  });
});
