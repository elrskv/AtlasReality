import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { CameraRig } from './camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyingApi, land, sky } from './journeyTesting';
import type { SkySnapshot } from './model';
import type { AtlasApi } from './ports';
import { fail, ok } from './result';
import { distance } from './vec';
import { knowledgeView, starInfo, stubApi } from './testing';

let bench: Bench;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
});

describe('a flight to a knowledge the sky does not show', () => {
  it('places the star beside the current one from what the window knows, and flies', async () => {
    const flown: number[] = [];
    const journey = make(
      stubApi({
        fly: (to) => {
          flown.push(to);
          return Promise.resolve(ok(arrival(to, 1)));
        },
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    const here = bench.stars.get(1)?.position ?? [0, 0, 0];
    expect(bench.stars.get(99)).toBeUndefined();
    const flying = journey.flyTo(99, { id: 99, name: 'Область', kind: 'overview' });
    // The star is on the sky as the window knew it, before the service has answered.
    expect(bench.stars.get(99)?.name).toBe('Область');
    expect(bench.stars.get(99)?.kind).toBe('overview');
    await flying;
    land(journey);
    const placed = bench.stars.get(99);
    expect(placed?.visited).toBe(true);
    expect(distance(placed?.position ?? [0, 0, 0], here)).toBeGreaterThan(0);
    expect(distance(placed?.position ?? [0, 0, 0], here)).toBeLessThan(200);
    expect(flown).toEqual([1, 99]);
    expect(journey.standingAt.value).toBe(99);
    expect(bench.stars.threads()).toContainEqual({ from: 1, to: 99, family: null });
  });

  it('does nothing where the star is unknown to the sky and to the window, or there is nowhere to stand it', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(99);
    // Standing nowhere yet: nothing to put the star beside.
    await journey.flyTo(98, { id: 98, name: 'x', kind: null });
    expect(journey.standingAt.value).toBeNull();
    expect(bench.stars.get(98)).toBeUndefined();
  });
});

describe('the trail at the entrance', () => {
  const standing: SkySnapshot = { ...sky, standingAt: 2 };

  it('learns where the author came from, so that the route goes on from there', async () => {
    const journey = make(
      stubApi({
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
        trail: () => Promise.resolve(ok({ standingAt: 2, cameFrom: 1 })),
      }),
    );
    journey.enter(standing);
    expect(journey.cameFrom.value).toBeNull();
    await flush();
    expect(journey.cameFrom.value).toBe(1);
  });

  it('lives without it when the trail cannot be read', async () => {
    const journey = make(stubApi({ trail: () => Promise.resolve(fail('offline', 'нет связи')) }));
    journey.enter(standing);
    await flush();
    expect(journey.cameFrom.value).toBeNull();
    expect(journey.standingAt.value).toBe(2);
  });

  it('does not take what the trail said after the author flew on', async () => {
    let answer: (value: ReturnType<typeof ok<{ standingAt: number; cameFrom: number }>>) => void = () =>
      undefined;
    const journey = make(
      stubApi({
        fly: (to) => Promise.resolve(ok(arrival(to, 2))),
        trail: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      }),
    );
    journey.enter(standing);
    await journey.flyTo(3);
    answer(ok({ standingAt: 2, cameFrom: 1 }));
    await flush();
    expect(journey.cameFrom.value).toBe(2);
  });
});

describe('the name of the current star', () => {
  it('never blanks: the sky gives it while the service has not answered', () => {
    const journey = make(stubApi({ knowledge: () => new Promise(() => undefined) }));
    expect(journey.standingName.value).toBe('');
    journey.enter({ ...sky, standingAt: 2 });
    expect(journey.knowledge.value).toBeNull();
    expect(journey.standingName.value).toBe('star 2');
  });

  it('follows a flight at once', async () => {
    const journey = make(
      stubApi({ fly: () => new Promise(() => undefined), knowledge: () => new Promise(() => undefined) }),
    );
    journey.enter(sky);
    void journey.flyTo(3);
    expect(journey.standingName.value).toBe('star 3');
    await flush();
    expect(journey.standingName.value).toBe('star 3');
  });
});

describe('the level of the camera', () => {
  it('is the level the camera was sent to', async () => {
    const journey = make(flyingApi);
    expect(journey.level.value).toBe('sky');
    journey.enter(sky);
    expect(journey.level.value).toBe('constellation');
    await journey.flyTo(2);
    expect(journey.level.value).toBe('star');
    land(journey);
    expect(journey.level.value).toBe('star');
  });
});

describe('laying a route', () => {
  const answered = (steps: number[]): SkySnapshot => ({
    constellations: [...sky.constellations, { questionId: 2, question: 'new', steps }],
    stars: [...sky.stars, ...steps.filter((s) => s > 4).map((s) => starInfo(s))],
    standingAt: null,
  });

  const settled = (): { journey: Journey; flights: MockInstance<CameraRig['flyTo']> } => {
    const journey = make(flyingApi);
    journey.enter(sky);
    land(journey);
    return { journey, flights: vi.spyOn(bench.camera, 'flyTo') };
  };

  it('brings the camera to the route', () => {
    const { journey, flights } = settled();
    journey.layRoute(answered([20, 21]), 2);
    expect(flights).toHaveBeenCalledTimes(1);
  });

  it('only lays a route that has no steps on the sky', () => {
    const { journey, flights } = settled();
    journey.layRoute({ ...answered([20, 21]), stars: sky.stars }, 2);
    expect(flights).not.toHaveBeenCalled();
    expect(journey.constellations.value).toHaveLength(2);
  });

  it('only lays the route during a flight of the author', () => {
    const { journey, flights } = settled();
    void journey.flyTo(2);
    flights.mockClear();
    journey.layRoute(answered([20, 21]), 2);
    expect(flights).not.toHaveBeenCalled();
    expect(bench.stars.get(20)).toBeDefined();
  });

  it('only lays the route while a card is open', () => {
    const { journey, flights } = settled();
    journey.openCard(3);
    journey.layRoute(answered([20, 21]), 2);
    expect(flights).not.toHaveBeenCalled();
    expect(bench.stars.get(20)).toBeDefined();
  });
});
