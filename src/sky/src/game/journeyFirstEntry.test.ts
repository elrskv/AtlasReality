// The first entry (task T53; criterion 1, clarification 6): an empty sky, or one with stars and no routes.

import { beforeEach, describe, expect, it } from 'vitest';
import { Asking } from './asking';
import { answered, apiOver, listOf, MemoryPending } from './askingTesting';
import { Bench, land, sky as skyOfTests } from './journeyTesting';
import type { AnsweredQuestion, SkySnapshot } from './model';
import { ok } from './result';
import { emptySky, InstantClock, starInfo, stubApi } from './testing';
import { positionsOf } from './placing';
import { constellationOrbit, levelAt } from './views';

let bench: Bench;
beforeEach(() => {
  bench = new Bench();
});

/** The journey and the asking over it, the service answering a question with the route of `skyOfTests`. */
function entered(sky: SkySnapshot) {
  const rows: AnsweredQuestion[] = [];
  const journey = bench.make(stubApi());
  const api = apiOver({
    ...listOf(() => rows),
    sky: () => Promise.resolve(ok(skyOfTests)),
    ask: (text) => {
      const row = answered(1, text, 1_000);
      rows.push(row);
      return Promise.resolve(ok(row));
    },
  });
  const asking = new Asking(api, new InstantClock(), new MemoryPending(), journey);
  journey.enter(sky);
  return { journey, asking };
}

describe('the first entry', () => {
  it('on an empty sky: the field is open, no stars, no threads, no traveller', async () => {
    const { journey, asking } = entered(emptySky);
    await asking.start(emptySky);
    land(journey);
    expect(asking.fieldOpen.value).toBe(true);
    expect(bench.stars.all()).toEqual([]);
    expect(bench.stars.threads()).toEqual([]);
    expect(journey.travellerShown).toBe(false);
    expect(levelAt(bench.camera.distance)).toBe('sky');
  });

  it('on an empty sky: after the first answer the traveller stands at the first star of the route', async () => {
    const { journey, asking } = entered(emptySky);
    await asking.start(emptySky);
    await asking.ask('Что такое свет?');
    expect(bench.stars.all()).toHaveLength(4);
    expect(journey.travellerShown).toBe(true);
    const first = bench.stars.get(1)?.position;
    expect([journey.traveller.x, journey.traveller.y, journey.traveller.z]).toEqual(first);
  });

  it('on an empty sky: after the first answer the camera comes to the constellation of the answer (BUG-012)', async () => {
    const { journey, asking } = entered(emptySky);
    await asking.start(emptySky);
    land(journey);
    const before = bench.camera.goalDistance;
    await asking.ask('Что такое свет?');
    for (let i = 0; i < 300; i++) journey.update(1 / 30);
    const route = skyOfTests.constellations[0]?.steps ?? [];
    const wanted = constellationOrbit(positionsOf(bench.stars, route), bench.camera.aspect);
    expect(journey.level.value).toBe('constellation');
    expect(bench.camera.goalDistance).not.toBe(before);
    expect(bench.camera.distance).toBeCloseTo(wanted.distance, 0);
    expect(journey.travellerShown).toBe(true);
  });

  it('on a sky with stars and no routes: the field is open, the stars lie, no traveller, no threads', async () => {
    const stars: SkySnapshot = { constellations: [], stars: [starInfo(1), starInfo(2)], standingAt: null };
    const { journey, asking } = entered(stars);
    await asking.start(stars);
    land(journey);
    expect(asking.fieldOpen.value).toBe(true);
    expect(bench.stars.all()).toHaveLength(2);
    expect(bench.stars.threads()).toEqual([]);
    expect(journey.travellerShown).toBe(false);
    expect(levelAt(bench.camera.distance)).toBe('sky');
  });

  it('on a sky with stars and no routes: the first answer puts the traveller at its first star', async () => {
    const stars: SkySnapshot = { constellations: [], stars: [starInfo(1), starInfo(2)], standingAt: null };
    const { journey, asking } = entered(stars);
    await asking.start(stars);
    await asking.ask('Что такое свет?');
    expect(journey.travellerShown).toBe(true);
    expect(journey.traveller.x).toBe(bench.stars.get(1)?.position[0]);
  });
});
