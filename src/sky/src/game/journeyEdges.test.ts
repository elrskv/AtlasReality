import { beforeEach, describe, expect, it } from 'vitest';
import type { CameraRig } from './camera';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { Arrival } from './model';
import type { AtlasApi } from './ports';
import { ok, type Result } from './result';
import type { StarStore } from './stars';
import { knowledgeView, stubApi } from './testing';
import { STAR_DISTANCE } from './views';

let bench: Bench;
let stars: StarStore;
let camera: CameraRig;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
  ({ stars, camera } = bench);
});

const trailTo = (id: number): number[] =>
  stars
    .threads()
    .filter((t) => t.family === null && t.to === id)
    .map((t) => t.from);

describe('merged knowledge', () => {
  it('takes the trail on to the knowledge landed on, with no thread of its own', async () => {
    const journey = make(stubApi({ fly: (to) => Promise.resolve(ok(arrival(to === 1 ? 3 : to, null))) }));
    journey.enter(sky);
    await journey.flyTo(4);
    await journey.flyTo(1);
    expect(journey.standingAt.value).toBe(3);
    // One flight was written, 4 → 3; there is no thread through 1.
    expect(trailTo(3)).toContain(4);
    expect(trailTo(1)).not.toContain(4);
  });

  it('applies only the answer to the latest move when the same star is asked twice', async () => {
    let finish: () => void = () => undefined;
    let first = true;
    const journey = make(
      stubApi({
        fly: (to): Promise<Result<Arrival>> => {
          if (to === 2 && first) {
            first = false;
            return new Promise((resolve) => {
              finish = () => {
                resolve(ok(arrival(70, 1)));
              };
            });
          }
          return Promise.resolve(ok(arrival(to === 2 ? 70 : to, to === 2 ? 3 : 70)));
        },
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    const x = journey.flyTo(2);
    const y = journey.flyTo(3);
    const again = journey.flyTo(2);
    await flush();
    finish();
    await Promise.all([x, y, again]);
    expect(journey.standingAt.value).toBe(70);
    expect(journey.cameFrom.value).toBe(3);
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
    await journey.back();
    expect(journey.standingAt.value).toBe(1);
  });
});
