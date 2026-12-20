import { beforeEach, describe, expect, it } from 'vitest';
import type { CameraRig } from '../camera/camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { Arrival } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { ok, type Result } from '../core/result';
import type { StarStore } from '../sky/stars';
import { knowledgeView, stubApi } from '../core/testing';
import { levelAt, STAR_DISTANCE } from '../camera/views';

let bench: Bench;
let stars: StarStore;
let camera: CameraRig;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
  ({ stars, camera } = bench);
});

describe('merged knowledge', () => {
  const loose = { constellations: [], stars: sky.stars, standingAt: null };

  it('takes the trail on to the knowledge landed on, with no thread of its own', async () => {
    const journey = make(stubApi({ fly: (to) => Promise.resolve(ok(arrival(to === 1 ? 3 : to, null, []))) }));
    journey.enter(loose);
    await journey.flyTo(4);
    await journey.flyTo(1);
    expect(journey.standingAt.value).toBe(3);
    // One flight was written, 4 → 3: the only thread on a sky without constellations.
    expect(stars.threads().map((t) => [t.from, t.to])).toEqual([[4, 3]]);
  });

  it('applies only the answer to the latest move, yet renames the trail for an earlier one', async () => {
    const answers: ((arrival: Arrival) => void)[] = [];
    const journey = make(
      stubApi({
        fly: () =>
          new Promise<Result<Arrival>>((resolve) => {
            answers.push((a) => {
              resolve(ok(a));
            });
          }),
      }),
    );
    journey.enter(loose);
    const x = journey.flyTo(2);
    const y = journey.flyTo(3);
    await flush();
    // The first flight landed on 70, merged; the author is already on the way to 3.
    answers[0]?.(arrival(70, null));
    await flush();
    expect(journey.standingAt.value).toBe(3);
    expect(journey.knowledge.value).toBeNull();
    expect(stars.threads().map((t) => [t.from, t.to])).toEqual([[70, 3]]);
    answers[1]?.(arrival(3, 70));
    await Promise.all([x, y]);
    expect(journey.standingAt.value).toBe(3);
    expect(journey.cameFrom.value).toBe(70);
  });
});

describe('a late answer merged into a star already on the sky', () => {
  it('lights that star though the author has flown on', async () => {
    const answers: ((arrival: Arrival) => void)[] = [];
    const journey = make(
      stubApi({
        fly: () =>
          new Promise<Result<Arrival>>((resolve) => {
            answers.push((a) => {
              resolve(ok(a));
            });
          }),
      }),
    );
    journey.enter({ constellations: [], stars: sky.stars, standingAt: null });
    const x = journey.flyTo(2);
    const y = journey.flyTo(3);
    await flush();
    expect(stars.get(4)?.visited).toBe(false);
    answers[0]?.(arrival(4, null, []));
    await flush();
    expect(stars.get(4)?.visited).toBe(true);
    expect(journey.standingAt.value).toBe(3);
    answers[1]?.(arrival(3, 4, []));
    await Promise.all([x, y]);
  });
});

describe('a trail standing off the sky', () => {
  it('asks for the star and stands there', async () => {
    const journey = make(stubApi({ knowledge: (id) => Promise.resolve(ok(knowledgeView(id))) }));
    journey.enter({ ...sky, standingAt: 99 });
    await flush();
    land(journey);
    expect(journey.standingAt.value).toBe(99);
    expect(stars.get(99)?.visited).toBe(true);
    expect(journey.knowledge.value?.star.id).toBe(99);
    expect(camera.lookingAt()).toEqual(stars.get(99)?.position);
  });

  it('stays put when the author moved before the answer', async () => {
    const journey = make(stubApi({ fly: flyOk, knowledge: (id) => Promise.resolve(ok(knowledgeView(id))) }));
    journey.enter({ ...sky, standingAt: 99 });
    void journey.flyTo(2);
    await flush();
    expect(journey.standingAt.value).toBe(2);
    expect(stars.get(99)).toBeUndefined();
  });
});

describe('the shape of the screen', () => {
  it('frames the star anew when the screen turns narrow', async () => {
    const journey = make(stubApi({ fly: flyOk }));
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    expect(camera.distance).toBeCloseTo(STAR_DISTANCE);
    journey.fit(9 / 16);
    land(journey);
    expect(camera.distance).toBeGreaterThan(STAR_DISTANCE * 1.3);
  });

  it('a little nearer by hand on a narrow screen is still the star: «Назад» goes back', async () => {
    const journey = make(stubApi({ fly: flyOk, back: () => Promise.resolve(ok(arrival(1, null))) }));
    journey.fit(9 / 16);
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    camera.dolly(0.2);
    land(journey);
    // Farther than a star is seen from on a wide screen: only the narrow screen makes this a star.
    expect(levelAt(camera.distance)).not.toBe('star');
    await journey.back();
    expect(journey.standingAt.value).toBe(1);
  });
});
