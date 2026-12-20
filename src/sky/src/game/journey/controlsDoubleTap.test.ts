import { describe, expect, it } from 'vitest';
import { CameraRig } from '../camera/camera';
import { gameControls } from './controls';
import { DOUBLE_TAP_MS, Gestures, type PointerSample } from '../input/input';
import { Journey } from './journey';
import { flush, land } from './journeyTesting';
import { ok } from '../core/result';
import { RouteChoice } from '../sky/routeChoice';
import { StarStore } from '../sky/stars';
import { knowledgeView, starInfo, stubApi } from '../core/testing';
import { skyOrbit } from '../camera/views';

const finger = (id: number, x: number, y: number, time: number): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

/** BUG-022: the constellation level (no thread to name), the sky under the finger may change between the taps. */
function setup(under: (x: number, y: number) => number | null) {
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(
    stubApi({
      fly: (to) =>
        Promise.resolve(
          ok({ trail: { standingAt: to, cameFrom: null }, knowledge: knowledgeView(to), firstVisit: false }),
        ),
    }),
    new StarStore(),
    camera,
    { arrive: () => undefined },
    new RouteChoice(),
  );
  journey.enter({ constellations: [], stars: [starInfo(1), starInfo(2), starInfo(3)], standingAt: 1 });
  land(journey);
  const gestures = new Gestures(gameControls(journey, camera, { pick: under }, { at: () => null }));
  const doubleTap = (x: number, y: number, time: number): void => {
    gestures.down(finger(1, x, y, time));
    gestures.up(finger(1, x, y, time + 40));
    gestures.down(finger(2, x, y, time + 110));
    gestures.up(finger(2, x, y, time + 150));
  };
  return { camera, journey, gestures, doubleTap };
}

describe('a double tap of a finger at the constellation level (§175, BUG-022)', () => {
  it('flies to a star that is not the one stood at', async () => {
    const { journey, doubleTap } = setup((x) => (x === 10 ? 2 : null));
    doubleTap(10, 10, 0);
    await flush();
    expect(journey.standingAt.value).toBe(2);
    expect(journey.card.value).toBeNull();
  });

  it('flies to the star the first tap was on though the sky under it changed since', async () => {
    let star: number | null = 2;
    const { journey, gestures } = setup(() => star);
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    star = 3;
    gestures.down(finger(2, 10, 10, 110));
    gestures.up(finger(2, 10, 10, 150));
    await flush();
    expect(journey.standingAt.value).toBe(2);
  });

  it('opens the card of the star stood at, with no flight', async () => {
    const { camera, journey, doubleTap } = setup(() => 1);
    const goal = camera.goalDistance;
    doubleTap(10, 10, 0);
    await flush();
    expect(journey.card.value).toBe(1);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.flying).toBe(false);
    expect(camera.goalDistance).toBe(goal);
  });

  it('a single tap names a star, never flies, however many times it is repeated slowly', async () => {
    const { camera, journey, gestures } = setup(() => 2);
    const goal = camera.goalDistance;
    for (const time of [0, 2_000, 4_000]) {
      gestures.down(finger(1, 10, 10, time));
      gestures.up(finger(1, 10, 10, time + 40));
      gestures.tick(time + 1_000);
      await flush();
      expect(journey.hinted.value).toBe(2);
    }
    expect(journey.standingAt.value).toBe(1);
    expect(journey.card.value).toBeNull();
    expect(camera.goalDistance).toBe(goal);
  });

  it('a single tap on the star stood at opens its card once no second tap can follow', () => {
    const { journey, gestures } = setup(() => 1);
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    expect(journey.card.value).toBeNull();
    gestures.tick(40 + DOUBLE_TAP_MS + 1);
    expect(journey.card.value).toBe(1);
  });

  it('a tap on empty sky clears the name', () => {
    let star: number | null = 2;
    const { journey, gestures } = setup(() => star);
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    expect(journey.hinted.value).toBe(2);
    star = null;
    gestures.down(finger(2, 10, 10, 2_000));
    gestures.up(finger(2, 10, 10, 2_040));
    expect(journey.hinted.value).toBeNull();
  });
});
