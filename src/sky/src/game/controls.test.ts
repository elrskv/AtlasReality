import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import { gameControls } from './controls';
import { Gestures, type PointerSample } from './input';
import { Journey } from './journey';
import { ok } from './result';
import { RouteChoice } from './routeChoice';
import { StarStore } from './stars';
import { knowledgeView, starInfo, stubApi } from './testing';
import { skyOrbit } from './views';

describe('gameControls', () => {
  it('sends moves to the camera and taps through the picker to the journey', async () => {
    const camera = new CameraRig(skyOrbit([]));
    const journey = new Journey(
      stubApi({
        fly: (to) =>
          Promise.resolve(
            ok({
              trail: { standingAt: to, cameFrom: null },
              knowledge: knowledgeView(to),
              firstVisit: false,
            }),
          ),
      }),
      new StarStore(),
      camera,
      { arrive: () => undefined },
      new RouteChoice(),
    );
    journey.enter({ constellations: [], stars: [starInfo(1)], standingAt: null });
    const controls = gameControls(journey, camera, { pick: (x) => (x > 50 ? 1 : null) });
    const before = camera.distance;
    controls.hold(true);
    controls.rotate(5, 5);
    controls.pan(5, 5);
    controls.dolly(1);
    controls.hold(false);
    expect(camera.distance).toBeLessThan(before);
    controls.hover(100, 0);
    expect(journey.hinted.value).toBe(1);
    controls.openCard({ x: 0, y: 0 });
    expect(journey.card.value).toBeNull();
    controls.openCard({ x: 100, y: 0 });
    expect(journey.card.value).toBe(1);
    controls.tap(100, 0, 'mouse');
    expect(journey.standingAt.value).toBe(1);
    journey.closeCard();
    controls.doubleTap(100, 0);
    expect(journey.card.value).toBe(1);
    journey.closeCard();
    controls.doubleTap(0, 0);
    expect(journey.card.value).toBeNull();
    controls.openCard(null);
    expect(journey.card.value).toBe(1);
    controls.back();
    await Promise.resolve();
  });

  it('a mouse click acts on the star that was under it when let go, though the camera moved since', () => {
    const camera = new CameraRig(skyOrbit([]));
    const journey = new Journey(
      stubApi(),
      new StarStore(),
      camera,
      { arrive: () => undefined },
      new RouteChoice(),
    );
    journey.enter({ constellations: [], stars: [starInfo(1), starInfo(2)], standingAt: null });
    let under = 1;
    const controls = gameControls(journey, camera, { pick: () => under });
    controls.mark(10, 10, 'mouse');
    under = 2;
    controls.doubleTap(10, 10);
    expect(journey.card.value).toBe(1);
    expect(journey.standingAt.value).toBeNull();
  });

  it('on the phone two taps on a way name it, then fly (once no double tap can follow): no card', async () => {
    const camera = new CameraRig(skyOrbit([]));
    const journey = new Journey(
      stubApi({
        fly: (to) =>
          Promise.resolve(
            ok({
              trail: { standingAt: to, cameFrom: null },
              knowledge: knowledgeView(to),
              firstVisit: false,
            }),
          ),
      }),
      new StarStore(),
      camera,
      { arrive: () => undefined },
      new RouteChoice(),
    );
    journey.enter({ constellations: [], stars: [starInfo(1)], standingAt: null });
    const gestures = new Gestures(gameControls(journey, camera, { pick: () => 1 }));
    const finger = (id: number, time: number): PointerSample => ({
      id,
      kind: 'touch',
      x: 10,
      y: 10,
      time,
      buttons: 1,
      button: 0,
    });
    gestures.down(finger(1, 0));
    gestures.up(finger(1, 40));
    expect(journey.hinted.value).toBe(1);
    expect(journey.standingAt.value).toBeNull();
    // Not a double tap (§171): that opens the card.
    gestures.down(finger(2, 1_000));
    gestures.up(finger(2, 1_040));
    // A tap that flies waits as a click does, so that a double tap can open the card instead.
    gestures.tick(2_000);
    await Promise.resolve();
    expect(journey.standingAt.value).toBe(1);
    expect(journey.card.value).toBeNull();
  });
});
