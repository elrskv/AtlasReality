// The way under the cursor and the label of the current star (spec F001, clarification 25, TD-43).

import { describe, expect, it } from 'vitest';
import { LabelState, type LabelLayout } from './labelLayout';
import { apart, boxOf, candidate, HEIGHT, layoutOf, MARGIN, WIDTH } from './labelLayoutTesting';
import { LABEL_MARGIN, type Projector } from './labels';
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
    expectOnScreen(layout, 1);
    expect(apart(boxOf(layout, 1), boxOf(layout, 0), MARGIN)).toBe(true);
  });

  it('finds another place when the screen clamp puts the lifted plate back on the current label', () => {
    // The current star at y = 10 (radius 7), its label at y 23..41; the plate's star at (600, 20).
    const layout = layoutOf([
      candidate(1, LabelKind.Current, [0, -350, 0]),
      candidate(2, LabelKind.Named, [-40, -340, 0]),
    ]);
    layout.layout(0, ballOf(7));
    expect(layout.topOf(0)).toBe(23);
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expectOnScreen(layout, 1);
    expect(apart(boxOf(layout, 1), boxOf(layout, 0), MARGIN)).toBe(true);
  });

  it('finds a clear place near the top edge when the label of the current star is tall', () => {
    const layout = layoutOf([
      candidate(1, LabelKind.Current, [0, -350, 0]),
      candidate(2, LabelKind.Named, [-40, -340, 0]),
    ]);
    layout.setSize(0, 94, 60);
    layout.layout(0, ballOf(7));
    expect(boxOf(layout, 0).bottom - boxOf(layout, 0).top).toBe(60);
    expectOnScreen(layout, 1);
    expect(apart(boxOf(layout, 1), boxOf(layout, 0), MARGIN)).toBe(true);
  });
});

/** A flat sky as above, but the ball of the current star (the origin) has radius `radius`, and the plate's star is a point. */
function ballOf(radius: number): Projector {
  return {
    viewport: flat.viewport,
    project(position, into) {
      const ok = flat.project(position, into);
      into.radius = position[1] === -350 ? radius : 0;
      return ok;
    },
  };
}

/** The label stands inside the screen, 8 px from its edges (the clamp of `labels.ts`). */
function expectOnScreen(layout: LabelLayout, i: number): void {
  const box = boxOf(layout, i);
  expect(box.left).toBeGreaterThanOrEqual(LABEL_MARGIN);
  expect(box.top).toBeGreaterThanOrEqual(LABEL_MARGIN);
  expect(box.right).toBeLessThanOrEqual(WIDTH - LABEL_MARGIN);
  expect(box.bottom).toBeLessThanOrEqual(HEIGHT - LABEL_MARGIN);
}
