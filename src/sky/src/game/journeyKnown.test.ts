import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { MAX_DISTANCE, type CameraRig } from './camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyingApi, flyOk, land, sky } from './journeyTesting';
import type { SkySnapshot } from './model';
import type { AtlasApi } from './ports';
import { fail, ok } from './result';
import { FLIGHT_SECONDS } from './spark';
import { distance } from './vec';
import { emptySky, knowledgeView, starInfo, stubApi } from './testing';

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

  it('does nothing where the star is unknown to the sky and to the window', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(99);
    expect(journey.standingAt.value).toBeNull();
    expect(bench.stars.get(99)).toBeUndefined();
  });

  it('flies from nowhere too: the star stands where the spark is, or where the camera looks', async () => {
    const journey = make(flyingApi);
    // A fresh sky with a route: the traveller's spark stands at its first star.
    journey.enter(sky);
    const spark = bench.stars.get(1)?.position ?? [0, 0, 0];
    await journey.flyTo(98, { id: 98, name: 'x', kind: null });
    expect(journey.standingAt.value).toBe(98);
    expect(distance(bench.stars.get(98)?.position ?? [0, 0, 0], spark)).toBeLessThan(200);
    // An empty sky: the camera's target.
    const empty = new Bench();
    const lone = empty.make(flyingApi);
    lone.enter(emptySky);
    await lone.flyTo(97, { id: 97, name: 'y', kind: null });
    expect(lone.standingAt.value).toBe(97);
    expect(distance(empty.stars.get(97)?.position ?? [0, 0, 0], empty.camera.lookingAt())).toBeLessThan(200);
  });

  it('takes a link of a card beside the star of the card, and closes the card once it is placed', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(1);
    journey.openCard(4);
    expect(journey.flyFromCard({ id: 99, name: 'Область', kind: null })).toBe(true);
    expect(journey.card.value).toBeNull();
    const placed = bench.stars.get(99)?.position ?? [0, 0, 0];
    const cardStar = bench.stars.get(4)?.position ?? [0, 0, 0];
    const standing = bench.stars.get(1)?.position ?? [0, 0, 0];
    expect(distance(placed, cardStar)).toBeLessThan(200);
    expect(distance(placed, cardStar)).toBeLessThan(distance(placed, standing));
  });

  it('flies from a card with no star under it: the link is placed by the spark', () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    journey.openCard(null);
    expect(journey.flyFromCard({ id: 99, name: 'Область', kind: null })).toBe(true);
    expect(journey.standingAt.value).toBe(99);
  });

  it('takes the made-up star off the trail when the service refuses the flight', async () => {
    const journey = make(
      stubApi({
        fly: (to) => (to === 99 ? Promise.resolve(fail('service', 'нет', 'not-found')) : flyOk(to)),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    land(journey);
    await journey.flyTo(99, { id: 99, name: 'Область', kind: null });
    expect(journey.notice.value).toBe('flight-refused');
    expect(bench.stars.get(99)).toBeUndefined();
    expect(bench.stars.threads().some((t) => t.from === 99 || t.to === 99)).toBe(false);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.travellerShown).toBe(true);
  });

  it('keeps the made-up star when only the connection failed: the flight stays on the screen', async () => {
    const journey = make(
      stubApi({ fly: (to) => (to === 99 ? Promise.resolve(fail('offline', 'нет связи')) : flyOk(to)) }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(99, { id: 99, name: 'Область', kind: null });
    expect(journey.notice.value).toBe('flight-not-written');
    expect(bench.stars.get(99)).toBeDefined();
    expect(journey.standingAt.value).toBe(99);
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

  it('only lays the route while the camera is still gliding to a star the author flew to', async () => {
    const { journey, flights } = settled();
    await journey.flyTo(2);
    // The spark has landed (1.4 s); the camera's spring has not.
    for (let t = 0; t < FLIGHT_SECONDS + 0.1; t += 1 / 30) journey.update(1 / 30);
    expect(bench.camera.gliding).toBe(true);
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

describe('the area of the current star', () => {
  const physics = { ...starInfo(2), largeArea: 'physics' as const };
  const withArea = { ...sky, stars: [starInfo(1), physics, starInfo(3), starInfo(4)] };

  it("is the sky star's while the service has not answered, so the line does not blink on a flight", () => {
    const journey = make(
      stubApi({ fly: () => new Promise(() => undefined), knowledge: () => new Promise(() => undefined) }),
    );
    journey.enter({ ...withArea, standingAt: 2 });
    expect(journey.standingArea.value).toBe('physics');
    void journey.flyTo(3);
    // The star flown to has no area on the sky: none until the service tells.
    expect(journey.standingArea.value).toBeNull();
    void journey.flyTo(2);
    expect(journey.standingArea.value).toBe('physics');
  });

  it("is the service's once it has answered", async () => {
    const journey = make(
      stubApi({
        knowledge: (id) => Promise.resolve(ok({ ...knowledgeView(id), largeAreas: ['life' as const] })),
      }),
    );
    journey.enter({ ...withArea, standingAt: 2 });
    await flush();
    expect(journey.standingArea.value).toBe('life');
  });
});

describe('a very wide view on a narrow screen', () => {
  it('stays the view it is after landing: the distance is held to what the camera can reach', () => {
    bench.camera.aspect = 0.05;
    const journey = make(flyingApi);
    journey.enter(sky);
    expect(journey.level.value).toBe('constellation');
    land(journey);
    expect(bench.camera.distance).toBeLessThanOrEqual(MAX_DISTANCE);
    expect(journey.level.value).toBe('constellation');
  });
});
