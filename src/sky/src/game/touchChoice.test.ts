import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import { gameControls } from './controls';
import { Gestures, type PointerSample } from './input';
import { Journey } from './journey';
import type { Plate } from './labels';
import type { KnowledgeId } from './model';
import { ok } from './result';
import { RouteChoice } from './routeChoice';
import { StarStore } from './stars';
import { knowledgeView, starInfo, stubApi } from './testing';
import { TouchChoice, type ChoiceAim } from './touchChoice';
import { skyOrbit } from './views';
import type { AimResult } from './wayAim';

/** A choice over a fake journey: the name moves with `hover`, flights are written down. */
function bench(result: AimResult | null) {
  const hinted = signal<KnowledgeId | null>(null);
  const flown: KnowledgeId[] = [];
  const plate = signal<Plate | null>(null);
  const aim: ChoiceAim = { at: () => result };
  let open = true;
  const choice = new TouchChoice(
    {
      hinted,
      hover: (id) => {
        hinted.value = id;
        plate.value =
          id === null
            ? null
            : {
                id,
                name: `star ${String(id)}`,
                caption: 'part',
                family: null,
                area: null,
                isWay: true,
                position: [0, 0, 0],
              };
      },
      flyTo: (id) => {
        flown.push(id);
        return Promise.resolve();
      },
    },
    aim,
    plate,
    () => open,
  );
  return {
    choice,
    hinted,
    flown,
    shut: () => {
      open = false;
    },
  };
}

describe('TouchChoice (scheme 3)', () => {
  it('a finger toward a way names it and shows the panel; it flies nowhere', () => {
    const b = bench({ kind: 'way', to: 7 });
    expect(b.choice.tap(5, 5, 'touch')).toBe(true);
    expect(b.hinted.value).toBe(7);
    expect(b.choice.way.value).toEqual({ name: 'star 7', caption: 'part' });
    expect(b.flown).toEqual([]);
  });

  it('the panel flies to the chosen way and goes', () => {
    const b = bench({ kind: 'way', to: 7 });
    b.choice.tap(5, 5, 'touch');
    b.choice.fly();
    expect(b.flown).toEqual([7]);
    expect(b.choice.way.value).toBeNull();
  });

  it('a tap with no way in that direction clears the choice and the name', () => {
    const b = bench({ kind: 'clear' });
    b.hinted.value = 7;
    b.choice.tap(5, 5, 'touch');
    expect(b.hinted.value).toBeNull();
    expect(b.choice.way.value).toBeNull();
  });

  it('is not for the mouse or the pen, nor off a star', () => {
    expect(bench({ kind: 'way', to: 7 }).choice.tap(5, 5, 'mouse')).toBe(false);
    expect(bench({ kind: 'way', to: 7 }).choice.tap(5, 5, 'pen')).toBe(false);
    expect(bench(null).choice.tap(5, 5, 'touch')).toBe(false);
  });

  it('goes with whatever clears the journey’s name', () => {
    const b = bench({ kind: 'way', to: 7 });
    b.choice.tap(5, 5, 'touch');
    b.hinted.value = null;
    expect(b.choice.chosen.value).toBeNull();
    expect(b.choice.way.value).toBeNull();
  });

  it('does not fly while the reveal absorbs the button', () => {
    const b = bench({ kind: 'way', to: 7 });
    b.choice.tap(5, 5, 'touch');
    b.shut();
    b.choice.fly();
    expect(b.flown).toEqual([]);
  });
});

describe('gameControls with scheme 3', () => {
  function world(aim: AimResult | null) {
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
    const choice = new TouchChoice(journey, { at: () => aim }, signal(null));
    const gestures = new Gestures(gameControls(journey, camera, { pick: () => 1 }, choice));
    return { journey, gestures };
  }
  const touch = (id: number, time: number): PointerSample => ({
    id,
    kind: 'touch',
    x: 10,
    y: 10,
    time,
    buttons: 1,
    button: 0,
  });
  const click = (time: number, button = 0, buttons = 1): PointerSample => ({
    id: 9,
    kind: 'mouse',
    x: 10,
    y: 10,
    time,
    buttons,
    button,
  });

  it('a finger does not fly; the mouse flies as before', async () => {
    const { journey, gestures } = world({ kind: 'way', to: 1 });
    gestures.down(touch(1, 0));
    gestures.up(touch(1, 40));
    gestures.down(touch(2, 1_000));
    gestures.up(touch(2, 1_040));
    expect(journey.standingAt.value).toBeNull();
    gestures.down(click(5_000));
    gestures.up(click(5_040, 0, 0));
    gestures.tick(6_000);
    await Promise.resolve();
    expect(journey.standingAt.value).toBe(1);
  });

  it('a double tap of a finger opens the card', () => {
    const { journey, gestures } = world({ kind: 'way', to: 1 });
    gestures.down(touch(1, 0));
    gestures.up(touch(1, 40));
    gestures.down(touch(2, 100));
    gestures.up(touch(2, 140));
    expect(journey.card.value).toBe(1);
    expect(journey.standingAt.value).toBeNull();
  });

  it('off scheme 3, a double tap on a star already named opens the card and flies nowhere', async () => {
    const { journey, gestures } = world(null);
    journey.hover(1);
    gestures.down(touch(1, 0));
    gestures.up(touch(1, 40));
    gestures.down(touch(2, 100));
    gestures.up(touch(2, 140));
    gestures.tick(2_000);
    await Promise.resolve();
    expect(journey.card.value).toBe(1);
    expect(journey.standingAt.value).toBeNull();
  });

  it('off scheme 3, one tap on a named star flies once the double tap is out of the question', async () => {
    const { journey, gestures } = world(null);
    journey.hover(1);
    gestures.down(touch(1, 0));
    gestures.up(touch(1, 40));
    expect(journey.standingAt.value).toBeNull();
    gestures.tick(2_000);
    await Promise.resolve();
    expect(journey.standingAt.value).toBe(1);
  });
});
