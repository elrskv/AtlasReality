// A finger's tap on a thread (spec F001 1.4.2, clarification 28, «схема 1», §175): with no star under the finger,
// the way whose thread is near it is what the tap names; a tap only names, a quick double tap flies to the
// way's star. The mouse takes no threads.

import { describe, expect, it } from 'vitest';
import { CameraRig } from '../camera/camera';
import { gameControls } from './controls';
import { Gestures, type PointerKind, type PointerSample } from '../input/input';
import { Journey } from './journey';
import { flush, land } from './journeyTesting';
import { ok } from '../core/result';
import { RouteChoice } from '../sky/routeChoice';
import { StarStore } from '../sky/stars';
import { knowledgeView, starInfo, stubApi } from '../core/testing';
import { skyOrbit } from '../camera/views';
import { WayAim, type WayProjector } from '../input/wayAim';

const THREAD = { x: 100, y: 100 };
const ELSEWHERE = { x: 300, y: 300 };

const press = (id: number, kind: PointerKind, at: { x: number; y: number }, time: number): PointerSample => ({
  id,
  kind,
  x: at.x,
  y: at.y,
  time,
  buttons: 1,
  button: 0,
});

/** The thread at `THREAD` leads to star 2; `star` is what the picker finds under a point, if anything. */
function setup(
  star: (x: number, y: number) => number | null = () => null,
  threadAim: Pick<WayAim, 'at'> = {
    at: (tap) => (tap.x === THREAD.x && tap.y === THREAD.y ? 2 : null),
  },
) {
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
  const gestures = new Gestures(gameControls(journey, camera, { pick: star }, threadAim));
  const tap = (kind: PointerKind, at: { x: number; y: number }, time: number): void => {
    gestures.down(press(1, kind, at, time));
    gestures.up(press(1, kind, at, time + 40));
  };
  return { camera, journey, gestures, tap };
}

describe('a finger on a thread', () => {
  it('names the way on a tap and flies nowhere', () => {
    const { camera, journey, gestures, tap } = setup();
    const goal = camera.goalDistance;
    tap('touch', THREAD, 0);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBe(1);
    expect(camera.goalDistance).toBe(goal);
  });

  it('names the way again on a slow second tap, and still flies nowhere', async () => {
    const { journey, gestures, tap } = setup();
    tap('touch', THREAD, 0);
    tap('touch', THREAD, 1_000);
    gestures.tick(2_000);
    await flush();
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.card.value).toBeNull();
  });

  it('flies to the way star on a quick double tap, with no card', async () => {
    const { journey, tap } = setup();
    tap('touch', THREAD, 0);
    tap('touch', THREAD, 110);
    await flush();
    expect(journey.standingAt.value).toBe(2);
    expect(journey.card.value).toBeNull();
  });

  it('clears the name on a tap away from the stars and the threads', () => {
    const { journey, gestures, tap } = setup();
    tap('touch', THREAD, 0);
    expect(journey.hinted.value).toBe(2);
    tap('touch', ELSEWHERE, 1_000);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBeNull();
  });

  it('prefers a star under the finger to a thread', () => {
    const { journey, gestures, tap } = setup(() => 3);
    tap('touch', THREAD, 0);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBe(3);
  });
});

describe('a finger and the sky between two taps', () => {
  it('flies to the thread the first tap named, though the threads moved on (BUG-022)', async () => {
    let named: number | null = 2;
    const { journey, tap } = setup(() => null, { at: () => named });
    tap('touch', THREAD, 0);
    named = null;
    tap('touch', THREAD, 110);
    await flush();
    expect(journey.standingAt.value).toBe(2);
  });

  it('names the star under a second tap when the first was on empty sky', () => {
    const { journey, gestures, tap } = setup((x) => (x === 20 ? 3 : null));
    tap('touch', { x: 10, y: 10 }, 0);
    tap('touch', { x: 20, y: 10 }, 110);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBe(3);
    expect(journey.standingAt.value).toBe(1);
  });

  it('names no thread beside the current star, where every thread starts, and names one past it', () => {
    const star = { x: 100, y: 100 };
    const projector: WayProjector = {
      atStarLevel: () => true,
      currentStar: () => star,
      wayEnds: () => [{ to: 2, at: { x: 400, y: 100 } }],
    };
    const { journey, gestures, tap } = setup(() => null, new WayAim(projector));
    tap('touch', { x: 120, y: 100 }, 0);
    gestures.tick(1_000);
    expect(journey.hinted.value).toBeNull();
    tap('touch', { x: 126, y: 100 }, 2_000);
    gestures.tick(3_000);
    expect(journey.hinted.value).toBe(2);
  });
});

describe('a finger on the current star', () => {
  it('opens its card once after a single tap, and once for a double tap, whose second tap is not a tap', () => {
    const single = setup(() => 1);
    land(single.journey);
    single.tap('touch', ELSEWHERE, 0);
    expect(single.journey.card.value).toBeNull();
    single.gestures.tick(2_000);
    expect(single.journey.card.value).toBe(1);
    const double = setup(() => 1);
    land(double.journey);
    double.tap('touch', ELSEWHERE, 0);
    double.tap('touch', ELSEWHERE, 110);
    expect(double.journey.card.value).toBe(1);
    double.journey.closeCard();
    double.gestures.tick(2_000);
    expect(double.journey.card.value).toBeNull();
    expect(double.journey.standingAt.value).toBe(1);
  });

  it('opens nothing while the camera still comes up to it: the approach is part of the flight', () => {
    const { journey, gestures, tap } = setup(() => 1);
    // Just entered: the spark stands, the camera is still gliding to the star.
    expect(journey.flying).toBe(true);
    tap('touch', ELSEWHERE, 0);
    gestures.tick(2_000);
    expect(journey.card.value).toBeNull();
    expect(journey.hinted.value).toBe(1);
  });
});

describe('the mouse and the pen', () => {
  it('take no threads: a click on one names nothing and flies nowhere', () => {
    const { journey, gestures, tap } = setup();
    tap('mouse', THREAD, 0);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBeNull();
    expect(journey.standingAt.value).toBe(1);
  });

  it('take no threads on a double click either', () => {
    const { journey, gestures, tap } = setup();
    tap('mouse', THREAD, 0);
    tap('mouse', THREAD, 110);
    gestures.tick(2_000);
    expect(journey.card.value).toBeNull();
  });

  it('a pen tap on a thread names nothing', () => {
    const { journey, gestures, tap } = setup();
    tap('pen', THREAD, 0);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBeNull();
    expect(journey.standingAt.value).toBe(1);
  });

  it('a mouse click on a star flies, a double click on a star opens its card', async () => {
    const click = setup(() => 3);
    click.tap('mouse', ELSEWHERE, 0);
    click.gestures.tick(2_000);
    await flush();
    expect(click.journey.standingAt.value).toBe(3);
    const double = setup(() => 3);
    double.tap('mouse', ELSEWHERE, 0);
    double.tap('mouse', ELSEWHERE, 110);
    double.gestures.tick(2_000);
    await flush();
    expect(double.journey.card.value).toBe(3);
    expect(double.journey.standingAt.value).toBe(1);
  });

  it('a pen tap on a star names it, and a second one flies', async () => {
    const { journey, gestures, tap } = setup(() => 3);
    tap('pen', ELSEWHERE, 0);
    gestures.tick(2_000);
    expect(journey.hinted.value).toBe(3);
    expect(journey.standingAt.value).toBe(1);
    tap('pen', ELSEWHERE, 3_000);
    gestures.tick(5_000);
    await flush();
    expect(journey.standingAt.value).toBe(3);
  });
});
