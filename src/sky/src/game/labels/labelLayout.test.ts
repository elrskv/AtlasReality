import { describe, expect, it } from 'vitest';
import { LABEL_FADE_SECONDS, LabelState } from './labelLayout';
import {
  apart,
  boxOf,
  candidate,
  FRAME,
  HEIGHT,
  layoutOf,
  MARGIN,
  orbit,
  shownIndices,
  sky,
  WIDTH,
} from './labelLayoutTesting';
import type { Projector } from './labels';
import { LABEL_RULES, LabelKind } from './starLabels';

describe('LabelLayout', () => {
  it('stands the current star below itself, always, even with no room', () => {
    const layout = layoutOf(sky(0, 0));
    layout.setReserved([{ left: 0, top: 0, width: WIDTH, height: HEIGHT }]);
    layout.layout(0, orbit(0));
    expect(layout.stateOf(0)).toBe(LabelState.Shown);
    expect(layout.topOf(0)).toBeGreaterThan(HEIGHT / 2);
  });

  it('keeps the current star on the screen even when it is drawn larger than the screen', () => {
    const layout = layoutOf(sky(0, 0));
    layout.layout(0, orbit(0, 20));
    expect(layout.stateOf(0)).toBe(LabelState.Shown);
    expect(layout.topOf(0) + layout.heightOf(0)).toBeLessThanOrEqual(HEIGHT);
  });

  it('stands a label of a star on the screen below its star', () => {
    const set = [candidate(1, LabelKind.Current, [0, 0, 0]), candidate(2, LabelKind.Way, [60, 0, 0])];
    const layout = layoutOf(set);
    layout.layout(0, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expect(layout.topOf(1)).toBeGreaterThan(HEIGHT / 2);
  });

  it('does not stand a label of a star behind the eye or off the screen', () => {
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Way, [0, 0, 5000]),
      candidate(3, LabelKind.Way, [4000, 0, 0]),
    ];
    const layout = layoutOf(set);
    layout.layout(0, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
    expect(layout.stateOf(2)).toBe(LabelState.Hidden);
  });

  it('does not stand a way on the ball of the current star, only one in front of it', () => {
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Way, [0, 0, -300]),
      candidate(3, LabelKind.Way, [0, 0, 50]),
    ];
    const layout = layoutOf(set);
    layout.layout(0, orbit(0, 100));
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
    expect(layout.stateOf(2)).toBe(LabelState.Shown);
  });

  it('puts the nearer way first, with no favour to the one already shown', () => {
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Way, [100, -40, 0]),
      candidate(3, LabelKind.Way, [60, -40, 0]),
    ];
    const layout = layoutOf(set);
    layout.setSize(1, 200, 18);
    layout.setSize(2, 200, 18);
    layout.layout(0, orbit(0));
    // Both would stand in each other's way; the nearer to the current star keeps its place.
    expect(layout.stateOf(2)).toBe(LabelState.Shown);
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
    layout.layout(FRAME, orbit(0));
    expect(layout.stateOf(2)).toBe(LabelState.Shown);
    // The other way drifts nearer: it takes the place at once, though the first stands, and not 0.5 s late.
    set[1] = candidate(2, LabelKind.Way, [30, -40, 0]);
    layout.setCandidates(set);
    layout.setSize(1, 200, 18);
    layout.setSize(2, 200, 18);
    layout.layout(2 * FRAME, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expect(layout.stateOf(2)).toBe(LabelState.Fading);
  });

  it('names no more ways than the mode allows', () => {
    const set = sky(40);
    for (const rules of [LABEL_RULES.full, LABEL_RULES.simple]) {
      const layout = layoutOf(set, rules);
      layout.layout(0, orbit(0.3));
      const ways = shownIndices(layout).filter((i) => layout.kindOf(i) === LabelKind.Way);
      expect(ways.length).toBeLessThanOrEqual(rules.maxWays);
    }
  });

  it('fades a label out over 0.2 s and then hides it', () => {
    const set = [candidate(1, LabelKind.Current, [0, 0, 0]), candidate(2, LabelKind.Way, [60, -40, 0])];
    const layout = layoutOf(set);
    const blind: Projector = { viewport: { width: WIDTH, height: HEIGHT }, project: () => false };
    layout.layout(0, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    layout.layout(1, blind);
    expect(layout.stateOf(1)).toBe(LabelState.Fading);
    layout.layout(1 + LABEL_FADE_SECONDS / 2, blind);
    expect(layout.stateOf(1)).toBe(LabelState.Fading);
    layout.layout(1 + LABEL_FADE_SECONDS + FRAME, blind);
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
  });

  it('fades a label that a reserved room pushes out, and brings it back when the room goes', () => {
    const set = [candidate(1, LabelKind.Current, [0, 0, 0]), candidate(2, LabelKind.Way, [60, -40, 0])];
    const layout = layoutOf(set);
    layout.layout(0, orbit(0));
    layout.setReserved([{ left: 0, top: 0, width: WIDTH, height: HEIGHT }]);
    layout.layout(1, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Fading);
    layout.setReserved([]);
    layout.layout(1 + FRAME, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
  });

  it('keeps a new label waiting while a fading one stands where it would', () => {
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Way, [60, -40, 0]),
      candidate(3, LabelKind.Way, [80, -40, 0]),
    ];
    const layout = layoutOf(set);
    layout.setSize(1, 200, 18);
    layout.setSize(2, 60, 18);
    layout.layout(0, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    expect(layout.stateOf(2)).toBe(LabelState.Hidden);
    // A room covers the right end of the first label only: it goes out, and the narrow one, which stands
    // over its left part, could stand.
    layout.setReserved([{ left: layout.leftOf(1) + 160, top: layout.topOf(1) - 5, width: 140, height: 30 }]);
    layout.layout(1, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Fading);
    expect(layout.stateOf(2)).toBe(LabelState.Hidden);
    layout.layout(1 + LABEL_FADE_SECONDS + FRAME, orbit(0));
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
    layout.layout(1 + LABEL_FADE_SECONDS + 2 * FRAME, orbit(0));
    expect(layout.stateOf(2)).toBe(LabelState.Shown);
  });

  it('keeps clear of the rooms reserved, with the margin', () => {
    const layout = layoutOf(sky(20));
    const rooms = [
      { left: 0, top: 0, width: WIDTH, height: 60 },
      { left: 300, top: HEIGHT - 70, width: 600, height: 70 },
    ];
    layout.setReserved(rooms);
    for (let turn = 0; turn < Math.PI * 2; turn += 0.05) {
      layout.layout(turn, orbit(turn));
      for (const i of shownIndices(layout)) {
        if (layout.kindOf(i) === LabelKind.Current) continue;
        for (const r of rooms) {
          const room = { left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height };
          expect(apart(boxOf(layout, i), room, MARGIN)).toBe(true);
        }
      }
    }
  });

  it('always stands the star under the cursor, over a label, a full room and the cap', () => {
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Named, [0, 0, 0]),
      ...sky(40, 0).slice(1),
    ];
    const layout = layoutOf(set, { maxWays: 0, fontPx: 13, currentPx: 16 });
    layout.setReserved([{ left: 0, top: 0, width: WIDTH, height: HEIGHT }]);
    layout.layout(0, orbit(0));
    expect(layout.stateOf(0)).toBe(LabelState.Shown);
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
    // It stands beside its star, whatever the room, the cap and the other labels say.
    expect(layout.leftOf(1)).toBeGreaterThan(WIDTH / 2);
  });

  it('ranks the ways from the current star even when it is off the screen', () => {
    const base = orbit(0);
    const far: Projector = {
      viewport: base.viewport,
      project(position, into) {
        const ok = base.project(position, into);
        if (position[0] === 0 && position[1] === 0 && position[2] === 0) into.x += 5000;
        return ok;
      },
    };
    const set = [
      candidate(1, LabelKind.Current, [0, 0, 0]),
      candidate(2, LabelKind.Way, [60, -40, 0]),
      candidate(3, LabelKind.Way, [-150, -40, 0]),
    ];
    const layout = layoutOf(set);
    layout.setSize(1, 700, 18);
    layout.setSize(2, 700, 18);
    layout.layout(0, far);
    expect(layout.stateOf(0)).toBe(LabelState.Hidden);
    // Screen-right of the way at -150 is nearer to the current star, which lies far to the right.
    expect(layout.stateOf(2)).toBe(LabelState.Shown);
    expect(layout.stateOf(1)).toBe(LabelState.Hidden);
  });

  it('has no labels for an empty set', () => {
    const layout = layoutOf([]);
    layout.layout(0, orbit(0));
    expect(layout.count).toBe(0);
  });

  it('keeps the state of a star across a new set, and gives a star new in it a hidden one', () => {
    const layout = layoutOf(sky(3, 1));
    layout.layout(0, orbit(0.3));
    expect(layout.stateOf(0)).toBe(LabelState.Shown);
    layout.setCandidates([candidate(50, LabelKind.Way, [10, 0, 0]), ...sky(3, 1)]);
    expect(layout.stateOf(0)).toBe(LabelState.Hidden);
    expect(layout.stateOf(1)).toBe(LabelState.Shown);
  });

  it('carries a kept star point to its new place in the set, so a tap before the next frame reads it (BUG-016)', () => {
    const set = [candidate(1, LabelKind.Current, [0, 0, 0]), candidate(2, LabelKind.Way, [60, 0, 0])];
    const layout = layoutOf(set);
    layout.layout(0, orbit(0));
    const x = layout.starXOf(1);
    const y = layout.starYOf(1);
    layout.setCandidates(set.slice().reverse());
    expect(layout.starXOf(0)).toBe(x);
    expect(layout.starYOf(0)).toBe(y);
  });
});
