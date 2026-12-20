// A full turn of the camera round a star with 40 ways (plan F001 1.2, «Проверка», criterion 7).

import { describe, expect, it } from 'vitest';
import { LabelState, type LabelLayout, type Room } from './labelLayout';
import {
  apart,
  boxOf,
  FRAME,
  HEIGHT,
  layoutOf,
  MARGIN,
  orbit,
  shownIndices,
  sky,
  WIDTH,
  type Box,
} from './labelLayoutTesting';
import { LABEL_RULES, LabelKind } from './starLabels';

const STEPS = 720;
const TURN = (Math.PI * 2) / STEPS;
/** 720 frames with hundreds of checks each: far over vitest's 5 s when the suite runs in parallel. */
const TURN_TIMEOUT_MS = 30_000;
/** The top bar and the row of the area, as the windows reserve them. */
const ROOMS: readonly Room[] = [
  { left: 0, top: 0, width: WIDTH, height: 48 },
  { left: 340, top: HEIGHT - 64, width: 600, height: 48 },
];
const asBox = (r: Room): Box => ({
  left: r.left,
  top: r.top,
  right: r.left + r.width,
  bottom: r.top + r.height,
});

/** Whether label `i` left because it is off the screen, behind a nearer label, or past the cap. */
function pushedOut(layout: LabelLayout, i: number, maxWays: number): boolean {
  if (!layout.onScreenAt(i)) return true;
  const box = boxOf(layout, i);
  let ways = 0;
  for (let j = 0; j < layout.count; j++) {
    if (j === i || layout.stateOf(j) !== LabelState.Shown) continue;
    if (layout.kindOf(j) === LabelKind.Way) ways++;
    if (layout.keyOf(j) < layout.keyOf(i) && !apart(boxOf(layout, j), box, MARGIN)) return true;
  }
  return ways >= maxWays;
}

describe('LabelLayout, a full turn of the camera over 40 ways', () => {
  const modes = [
    ['full', LABEL_RULES.full],
    ['simple', LABEL_RULES.simple],
  ] as const;

  it.each(modes)(
    'in %s mode: no two labels closer than 4 px, caps kept, the current star always shown',
    (_name, rules) => {
      const layout = layoutOf(sky(40, 5), rules);
      layout.setReserved(ROOMS);
      let shownWays = 0;
      for (let step = 0; step < STEPS; step++) {
        layout.layout(step * FRAME, orbit(step * TURN));
        const shown = shownIndices(layout);
        expect(layout.stateOf(0)).toBe(LabelState.Shown);
        // The current star's label always stands; no other may touch the top bar or the area row.
        for (const i of shown.filter((k) => layout.kindOf(k) !== LabelKind.Current))
          for (const room of ROOMS) expect(apart(boxOf(layout, i), asBox(room), MARGIN)).toBe(true);
        const ways = shown.filter((i) => layout.kindOf(i) === LabelKind.Way).length;
        expect(ways).toBeLessThanOrEqual(rules.maxWays);
        shownWays = Math.max(shownWays, ways);
        shown.forEach((a, k) => {
          for (const b of shown.slice(k + 1))
            expect(apart(boxOf(layout, a), boxOf(layout, b), MARGIN)).toBe(true);
        });
      }
      // The sky is crowded: the test does not pass on an empty one.
      expect(shownWays).toBeGreaterThan(2);
    },
    // About a second alone; several times that when the whole suite shares the processor.
    TURN_TIMEOUT_MS,
  );

  it.each(modes)('in %s mode: a label leaves within 0.5 s of coming only when pushed out', (_name, rules) => {
    const set = sky(40, 5);
    const layout = layoutOf(set, rules);
    const state = new Uint8Array(set.length);
    const changed = new Float64Array(set.length).fill(-10);
    let violations = 0;
    for (let step = 0; step < STEPS; step++) {
      const seconds = step * FRAME;
      layout.layout(seconds, orbit(step * TURN));
      for (let i = 0; i < layout.count; i++) {
        const now = layout.stateOf(i);
        const was = state[i] ?? 0;
        const left = was === LabelState.Shown && now === LabelState.Fading;
        const quick = seconds - (changed[i] ?? 0) < 0.5;
        if (left && quick && !pushedOut(layout, i, rules.maxWays)) violations++;
        if (now !== was) changed[i] = seconds;
        state[i] = now;
      }
    }
    expect(violations).toBe(0);
  });
});
