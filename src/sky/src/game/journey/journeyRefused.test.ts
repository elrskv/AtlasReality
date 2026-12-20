import { beforeEach, describe, expect, it } from 'vitest';
import { Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { Journey } from './journey';
import type { Arrival } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, type Result } from '../core/result';
import { emptySky, stubApi } from '../core/testing';

let bench: Bench;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
});

describe('a flight to a made-up star that the service does not take', () => {
  it('takes the made-up star off the trail when the service refuses the flight', async () => {
    const journey = make(
      stubApi({
        fly: (to) => (to === 99 ? Promise.resolve(fail('service', 'нет', 'not-found', 404)) : flyOk(to)),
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

  it('keeps the made-up star when the service failed (5xx): only a refusal is final', async () => {
    const journey = make(
      stubApi({
        fly: (to) => (to === 99 ? Promise.resolve(fail('service', 'сбой', 'boom', 500)) : flyOk(to)),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(99, { id: 99, name: 'Область', kind: null });
    expect(journey.notice.value).toEqual({ kind: 'flight-unconfirmed', detail: 'сбой' });
    expect(bench.stars.get(99)).toBeDefined();
    expect(journey.standingAt.value).toBe(99);
  });

  it('puts the spark and the camera back when a refused flight had no star to return to', async () => {
    const refusing = stubApi({ fly: () => Promise.resolve(fail('service', 'нет', 'not-found', 404)) });
    const journey = make(refusing);
    journey.enter(sky);
    const spark = bench.stars.get(1)?.position ?? [0, 0, 0];
    const orbit = bench.camera.orbit();
    const level = journey.level.value;
    journey.openCard(null);
    journey.flyFromCard({ id: 99, name: 'Область', kind: null });
    await flush();
    land(journey);
    expect(journey.notice.value).toBe('flight-refused');
    expect(journey.standingAt.value).toBeNull();
    expect(bench.stars.get(99)).toBeUndefined();
    expect(journey.traveller).toEqual({ x: spark[0], y: spark[1], z: spark[2] });
    expect(bench.camera.lookingAt()).toEqual(orbit.target);
    expect(bench.camera.distance).toBeCloseTo(orbit.distance, 1);
    expect(journey.level.value).toBe(level);
    // On an empty sky the spark was not drawn: it is not drawn again.
    const empty = new Bench();
    const lone = empty.make(refusing);
    lone.enter(emptySky);
    await lone.flyTo(97, { id: 97, name: 'y', kind: null });
    expect(lone.travellerShown).toBe(false);
  });

  it('keeps a star on the trail when a late refusal comes after the author flew back to it', async () => {
    let refuse: (r: Result<Arrival>) => void = () => undefined;
    let asked = 0;
    const journey = make(
      stubApi({
        fly: (to) => {
          if (to !== 99) return flyOk(to);
          asked += 1;
          if (asked > 1) return flyOk(to);
          return new Promise((resolve) => {
            refuse = resolve;
          });
        },
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    void journey.flyTo(99, { id: 99, name: 'Область', kind: null });
    void journey.flyTo(2);
    void journey.flyTo(99);
    // The first flight is sent once the write queue reaches it; the others wait behind it.
    await flush();
    refuse(fail<Arrival>('service', 'нет', 'not-found', 404));
    await flush();
    expect(journey.standingAt.value).toBe(99);
    expect(bench.stars.get(99)).toBeDefined();
    expect(bench.stars.threads()).toContainEqual({ from: 99, to: 2, family: null });
  });
});
