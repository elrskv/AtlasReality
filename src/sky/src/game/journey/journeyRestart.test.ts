// Entry after the service restarted or lost its session (spec F001 1.4, clarification 7, TD-43): the trail is
// empty (`standingAt: null`) but the sky has routes. The camera stands at the last asked question, at the
// level of the constellation; the stars visited burn; the sky makes no new step of the trail.

import { beforeEach, describe, expect, it } from 'vitest';
import { Bench, land } from './journeyTesting';
import type { SkySnapshot } from '../core/model';
import { fail } from '../core/result';
import { starInfo, stubApi } from '../core/testing';
import { positionsOf } from '../camera/placing';
import { constellationOrbit, levelAt } from '../camera/views';

const afterRestart: SkySnapshot = {
  constellations: [
    { questionId: 1, question: 'first', steps: [1, 2, 3] },
    { questionId: 2, question: 'last', steps: [3, 4, 5] },
  ],
  stars: [starInfo(1, 1, true), starInfo(2, 2, true), starInfo(3, 3, true), starInfo(4), starInfo(5)],
  standingAt: null,
};

let bench: Bench;
beforeEach(() => {
  bench = new Bench();
});

describe('the entry after the service lost its session', () => {
  it('stands at the last asked question, at the level of the constellation, with the visited stars burning', () => {
    const asked: string[] = [];
    const spy = (name: string) => () => {
      asked.push(name);
      return Promise.resolve(fail<never>('offline', name));
    };
    const journey = bench.make(stubApi({ trail: spy('trail'), fly: spy('fly'), back: spy('back') }));
    journey.enter(afterRestart);
    land(journey);
    const wanted = constellationOrbit(positionsOf(bench.stars, [3, 4, 5]), bench.camera.aspect);
    expect(journey.level.value).toBe('constellation');
    expect(levelAt(bench.camera.distance)).toBe('constellation');
    expect(bench.camera.distance).toBeCloseTo(wanted.distance, 0);
    expect(journey.standingAt.value).toBeNull();
    expect([1, 2, 3].map((id) => bench.stars.get(id)?.visited)).toEqual([true, true, true]);
    expect([4, 5].map((id) => bench.stars.get(id)?.visited)).toEqual([false, false]);
    // No step of the trail was made or asked for.
    expect(asked).toEqual([]);
  });
});
