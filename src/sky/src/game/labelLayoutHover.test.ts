// The way under the cursor and the label of the current star (spec F001, clarification 25, TD-43).

import { describe, expect, it } from 'vitest';
import { LabelState } from './labelLayout';
import { apart, boxOf, candidate, HEIGHT, layoutOf, MARGIN, WIDTH } from './labelLayoutTesting';
import type { Projector } from './labels';
import { LabelKind } from './starLabels';

/** A flat sky: a star at world `[x, y, 0]` is at the screen's centre plus that; the origin is a ball of 20 px. */
const flat: Projector = {
  viewport: { width: WIDTH, height: HEIGHT },
  project(position, into) {
    into.x = WIDTH / 2 + position[0];
    into.y = HEIGHT / 2 + position[1];
    into.depth = 100;
    into.scale = 1;
    into.radius = position[0] === 0 && position[1] === 0 ? 20 : 0;
    return true;
  },
};

describe('LabelLayout, the star under the cursor', () => {
  it('stands the plate beside its star when it does not run into the label of the current star', () => {
    const layout = layoutOf([
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Named, [200, 0, 0]),
    ]);
    layout.layout(0, flat);
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expect(layout.leftOf(1)).toBeGreaterThan(layout.starXOf(1));
    expect(layout.topOf(1)).toBeGreaterThan(layout.starYOf(1));
  });

  it('stands the plate over its star when beside it, it would cover the label of the current star', () => {
    const layout = layoutOf([
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Named, [-40, 15, 0]),
    ]);
    layout.layout(0, flat);
    expect(layout.stateOf(0)).toBe(LabelState.Shown);
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expect(boxOf(layout, 1).bottom).toBeLessThanOrEqual(layout.starYOf(1));
    expect(layout.leftOf(1) + layout.widthOf(1) / 2).toBeCloseTo(layout.starXOf(1), 0);
    expect(apart(boxOf(layout, 1), boxOf(layout, 0), MARGIN)).toBe(true);
  });

  it('keeps the plate over its star on the screen near the top edge', () => {
    const layout = layoutOf([
      candidate(1, LabelKind.Current, [0, -330, 0]),
      candidate(2, LabelKind.Named, [-40, -320, 0]),
    ]);
    layout.layout(0, flat);
    expect(layout.topOf(1)).toBeGreaterThanOrEqual(0);
  });
});
