import { beforeEach, describe, expect, it } from 'vitest';
import type { CameraRig } from './camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyingApi, land, sky } from './journeyTesting';
import type { Arrival } from './model';
import type { AtlasApi } from './ports';
import { fail, ok, type Result } from './result';
import { burns, type StarStore } from './stars';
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

  it('takes the last constellation in the order the service gives, not by number', () => {
    const journey = make(stubApi());
    journey.enter({
      ...sky,
      constellations: [
        { questionId: 5, question: 'asked first', steps: [1] },
        { questionId: 2, question: 'asked last', steps: [3, 4] },
      ],
    });
    land(journey);
    const [a, b] = [stars.get(3)?.position ?? [0, 0, 0], stars.get(4)?.position ?? [0, 0, 0]];
    camera.lookingAt().forEach((v, i) => {
      expect(v).toBeCloseTo(((a[i] ?? 0) + (b[i] ?? 0)) / 2);
    });
    expect(journey.traveller.x).toBe(stars.get(1)?.position[0]);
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
    expect(stars.get(2)?.kindled).toBe(true);
    expect(bench.buzzes).toBe(1);
    expect(journey.knowledge.value?.star.id).toBe(2);
    expect(stars.get(10)).toBeDefined();
    expect(journey.notice.value).toBeNull();
  });

  it('sets a star alight once, when the answer of the flight comes after the landing', async () => {
    let answer: (value: Result<Arrival>) => void = () => undefined;
    const journey = make(stubApi({ fly: () => new Promise((resolve) => (answer = resolve)) }));
    journey.enter(sky);
    const flying = journey.flyTo(2);
    await flush();
    land(journey);
    const landed = stars.get(2);
    expect(landed !== undefined && burns(landed)).toBe(false);
    answer(ok(arrival(2, null)));
    await flying;
    const lit = stars.get(2);
    expect(lit !== undefined && burns(lit)).toBe(true);
    expect(lit?.kindled).toBe(true);
  });

  it('keeps a star dim through a failed flight while another flight to it waits', async () => {
    const answers: ((value: Result<Arrival>) => void)[] = [];
    const journey = make(stubApi({ fly: () => new Promise((resolve) => answers.push(resolve)) }));
    journey.enter(sky);
    const flights = [journey.flyTo(2), journey.flyTo(3), journey.flyTo(2)];
    await flush();
    answers[0]?.(fail('offline', 'нет связи'));
    await flush();
    answers[1]?.(ok(arrival(3, null)));
    await flush();
    land(journey);
    const waiting = stars.get(2);
    expect(waiting !== undefined && burns(waiting)).toBe(false);
    answers[2]?.(ok(arrival(2, null)));
    await Promise.all(flights);
    const lit = stars.get(2);
    expect(lit !== undefined && burns(lit)).toBe(true);
    expect(lit?.kindled).toBe(true);
  });

  it('lets a star burn without catching fire when the flight was not written', async () => {
    const journey = make(stubApi({ fly: () => Promise.resolve(fail('offline', 'нет связи')) }));
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    const landed = stars.get(2);
    expect(landed !== undefined && burns(landed)).toBe(true);
    expect(landed?.kindled).toBeUndefined();
  });

  it('does not set a star alight that the author first visited elsewhere', async () => {
    const journey = make(
      stubApi({ fly: (to) => Promise.resolve(ok({ ...arrival(to, null), firstVisit: false })) }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    expect(stars.get(2)?.visited).toBe(true);
    expect(stars.get(2)?.kindled).toBeUndefined();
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

  it('stands where the service landed when the knowledge was merged into another', async () => {
    const journey = make(stubApi({ fly: (to) => Promise.resolve(ok(arrival(to === 2 ? 70 : 3, null))) }));
    journey.enter(sky);
    await journey.flyTo(2);
    // Not on the sky: a star for it where the asked one stands, with its ways around.
    expect(journey.standingAt.value).toBe(70);
    expect(stars.get(70)?.position).toEqual(stars.get(2)?.position);
    // The visit was written to the knowledge landed on: that star catches fire.
    expect(stars.get(70)?.kindled).toBe(true);
    expect(stars.get(10)).toBeDefined();
    // On the sky: the author is taken to it.
    await journey.flyTo(1);
    expect(journey.standingAt.value).toBe(3);
    land(journey);
    expect(camera.lookingAt()).toEqual(stars.get(3)?.position);
  });

  it('tells when the atlas refused the flight, and the traveller stays where it was; the star stays', async () => {
    const journey = make(
      stubApi({
        fly: () => Promise.resolve(fail('service', 'ошибка', 'unexpected', 422)),
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id, [way(10, 'cause')]))),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    expect(journey.notice.value).toBe('flight-refused');
    expect(journey.standingAt.value).toBeNull();
    expect(stars.get(2)).toBeDefined();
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
