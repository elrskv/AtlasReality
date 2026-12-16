import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import { gameControls } from './controls';
import { Gestures, type PointerSample } from './input';
import { Journey } from './journey';
import { RouteChoice } from './routeChoice';
import { StarStore } from './stars';
import { starInfo, stubApi } from './testing';
import { TouchChoice } from './touchChoice';
import { skyOrbit } from './views';
import { computed } from '@preact/signals-core';

const finger = (id: number, x: number, y: number, time: number): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

/** BUG-022: the constellation level (the aim is null), the sky under the finger may change between the taps. */
function setup(under: (x: number, y: number) => number | null) {
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(
    stubApi(),
    new StarStore(),
    camera,
    { arrive: () => undefined },
    new RouteChoice(),
  );
  journey.enter({ constellations: [], stars: [starInfo(1), starInfo(2), starInfo(3)], standingAt: 1 });
  const choice = new TouchChoice(
    journey,
    { at: () => null },
    computed(() => null),
  );
  const gestures = new Gestures(gameControls(journey, camera, { pick: under }, choice));
  return { camera, journey, gestures };
}

describe('a double tap of a finger at the constellation level (BUG-022)', () => {
  it('opens the card of a star that is not the one stood at: no flight, no camera move', () => {
    const { camera, journey, gestures } = setup((x) => (x === 10 ? 2 : null));
    const goal = camera.goalDistance;
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    gestures.down(finger(2, 10, 10, 110));
    gestures.up(finger(2, 10, 10, 150));
    gestures.tick(2_000);
    expect(journey.card.value).toBe(2);
    expect(journey.standingAt.value).toBe(1);
    expect(camera.goalDistance).toBe(goal);
  });

  it('opens the card of the star the first tap was on though the sky under it changed since', () => {
    let star: number | null = 2;
    const { journey, gestures } = setup(() => star);
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    star = 3;
    gestures.down(finger(2, 10, 10, 110));
    gestures.up(finger(2, 10, 10, 150));
    expect(journey.card.value).toBe(2);
    expect(journey.standingAt.value).toBe(1);
  });

  it('opens the card of the star stood at, with no flight', () => {
    const { camera, journey, gestures } = setup(() => 1);
    const goal = camera.goalDistance;
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    gestures.down(finger(2, 10, 10, 110));
    gestures.up(finger(2, 10, 10, 150));
    gestures.tick(2_000);
    expect(journey.card.value).toBe(1);
    expect(camera.goalDistance).toBe(goal);
  });

  it('a single tap still names the star, and flies nowhere', () => {
    const { camera, journey, gestures } = setup(() => 2);
    const goal = camera.goalDistance;
    gestures.down(finger(1, 10, 10, 0));
    gestures.up(finger(1, 10, 10, 40));
    gestures.tick(2_000);
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.card.value).toBeNull();
    expect(camera.goalDistance).toBe(goal);
  });
});
