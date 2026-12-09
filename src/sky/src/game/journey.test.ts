import { beforeEach, describe, expect, it } from 'vitest';
import type { CameraRig } from './camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyingApi, land, sky } from './journeyTesting';
import type { Arrival } from './model';
import type { AtlasApi } from './ports';
import { fail, ok } from './result';
import type { StarStore } from './stars';
import { emptySky, knowledgeView, stubApi, way } from './testing';
import { levelAt } from './views';

let bench: Bench;
let stars: StarStore;
let camera: CameraRig;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
  ({ stars, camera } = bench);
});

describe('entering the sky', () => {
  it('opens the overview on an empty sky', () => {
    make(stubApi()).enter(emptySky);
    land(make(stubApi()));
    expect(stars.all()).toEqual([]);
    expect(levelAt(camera.distance)).toBe('sky');
  });

  it('goes to the last constellation when there is no trail', () => {
    const journey = make(stubApi());
    journey.enter(sky);
    land(journey);
    expect(stars.all()).toHaveLength(4);
    expect(levelAt(camera.distance)).toBe('constellation');
    // Clarification 6: the traveller waits at the first star of the first route.
    expect(journey.travellerShown).toBe(true);
    expect(journey.traveller).toEqual(
      Object.fromEntries(['x', 'y', 'z'].map((k, i) => [k, stars.get(1)?.position[i]])),
    );
  });

  it('stands at the star of the trail and shows its ways', async () => {
    const journey = make(
      stubApi({ knowledge: (id) => Promise.resolve(ok(knowledgeView(id, [way(10, 'cause')]))) }),
    );
    journey.enter({ ...sky, standingAt: 2 });
    await Promise.resolve();
    land(journey);
    expect(journey.standingAt.value).toBe(2);
    expect(journey.travellerShown).toBe(true);
    expect(levelAt(camera.distance)).toBe('star');
    expect(stars.get(10)).toBeDefined();
    expect(journey.nextStep.value).toBe(3);
  });
});

describe('flights', () => {
  it('flies at once, kindles the star on arrival and buzzes', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    const flying = journey.flyTo(2);
    expect(journey.standingAt.value).toBe(2);
    expect(stars.get(2)?.visited).toBe(false);
    await flying;
    land(journey);
    expect(stars.get(2)?.visited).toBe(true);
    expect(bench.buzzes).toBe(1);
    expect(journey.knowledge.value?.star.id).toBe(2);
    expect(stars.get(10)).toBeDefined();
    expect(journey.notice.value).toBeNull();
  });

  it('keeps the flight and tells when it was not written', async () => {
    const journey = make(stubApi({ fly: () => Promise.resolve(fail('offline', 'нет связи')) }));
    journey.enter(sky);
    await journey.flyTo(3);
    land(journey);
    expect(journey.standingAt.value).toBe(3);
    expect(stars.get(3)?.visited).toBe(true);
    expect(journey.notice.value).toBe('flight-not-written');
    journey.dismissNotice();
    expect(journey.notice.value).toBeNull();
  });

  it('leaves the thread of the trail behind and the old ways go', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(10);
    expect(stars.threads()).toContainEqual({ from: 1, to: 10, family: 'cause' });
    expect(stars.threads()).not.toContainEqual({ from: 1, to: 11, family: null });
  });

  it('ignores a star not on the sky, and a flight to where it stands recentres', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(99);
    expect(journey.standingAt.value).toBeNull();
    await journey.flyTo(1);
    camera.pan(-500, 0);
    await journey.flyTo(1);
    expect(camera.moved.value).toBe(false);
  });

  it('drops an answer that came after the author flew on, and writes in order', async () => {
    const order: number[] = [];
    let answer: (value: ReturnType<typeof ok<Arrival>>) => void = () => undefined;
    const journey = make(
      stubApi({
        fly: (to) => {
          order.push(to);
          return to === 1
            ? new Promise((resolve) => {
                answer = resolve;
              })
            : Promise.resolve(ok(arrival(to, 1)));
        },
      }),
    );
    journey.enter(sky);
    const slow = journey.flyTo(1);
    const fast = journey.flyTo(2);
    await Promise.resolve();
    // The second write waits for the first.
    expect(order).toEqual([1]);
    answer(ok(arrival(1, null)));
    await Promise.all([slow, fast]);
    expect(order).toEqual([1, 2]);
    expect(journey.knowledge.value?.star.id).toBe(2);
    expect(journey.cameFrom.value).toBe(1);
  });

  it('tells when the atlas refused the flight, and still shows the star', async () => {
    const journey = make(
      stubApi({
        fly: () => Promise.resolve(fail('service', 'ошибка', 'unexpected')),
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id, [way(10, 'cause')]))),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    expect(journey.notice.value).toBe('flight-refused');
    expect(journey.knowledge.value?.star.id).toBe(2);
    expect(stars.get(10)).toBeDefined();
  });

  it('tells about a failed flight even after flying on', async () => {
    let fail2: (value: ReturnType<typeof fail<Arrival>>) => void = () => undefined;
    const journey = make(
      stubApi({
        fly: (to) =>
          to === 2
            ? new Promise((resolve) => {
                fail2 = resolve;
              })
            : Promise.resolve(ok(arrival(to, 2))),
      }),
    );
    journey.enter(sky);
    const first = journey.flyTo(2);
    const second = journey.flyTo(3);
    await flush();
    fail2(fail('offline', 'нет связи'));
    await first;
    expect(journey.notice.value).toBe('flight-not-written');
    await second;
  });

  it('lights a star whose flight was cut short by the next', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    await journey.flyTo(1);
    journey.update(0.1);
    await journey.flyTo(2);
    expect(stars.get(1)?.visited).toBe(true);
  });

  it('keeps what the service said about a star after leaving it', async () => {
    const journey = make(
      stubApi({
        fly: (to) =>
          Promise.resolve(
            ok({
              ...arrival(to, null),
              knowledge: {
                ...knowledgeView(to, [way(10)]),
                star: { ...knowledgeView(to).star, generality: 777 },
              },
            }),
          ),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(10);
    expect(stars.get(10)?.generality).toBe(777);
    await journey.flyTo(1);
    expect(stars.get(10)?.generality).toBe(777);
  });
});
