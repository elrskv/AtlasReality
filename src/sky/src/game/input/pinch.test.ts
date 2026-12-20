// A pinch moves the camera once per round of both fingers (BUG-005): input.ts, `Gestures`.

import { beforeEach, describe, expect, it } from 'vitest';
import { Gestures, type Controls, type PointerSample } from './input';

/** Records what moves the camera; the rest of the controls do nothing here. */
function recorder(): { controls: Controls; actions: string[] } {
  const actions: string[] = [];
  const ignore = (): void => undefined;
  const controls: Controls = {
    hold: ignore,
    rotate: (dx, dy) => actions.push(`rotate ${String(dx)} ${String(dy)}`),
    pan: (dx, dy) => actions.push(`pan ${String(dx)} ${String(dy)}`),
    dolly: (amount) => actions.push(`dolly ${amount.toFixed(2)}`),
    tap: ignore,
    hover: ignore,
    unhover: ignore,
    openCard: ignore,
    mark: ignore,
    doubleTap: () => false,
    back: ignore,
  };
  return { controls, actions };
}

const finger = (id: number, x: number, y: number, time = 0): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

let actions: string[];
let gestures: Gestures;

beforeEach(() => {
  const r = recorder();
  actions = r.actions;
  gestures = new Gestures(r.controls);
  gestures.down(finger(1, 100, 0));
  gestures.down(finger(2, 200, 0));
});

describe('a pinch', () => {
  it('moves the camera once per round of both fingers, so steps in turn do not swing it', () => {
    gestures.move(finger(1, 90, 0));
    gestures.move(finger(2, 210, 0));
    gestures.move(finger(1, 80, 0));
    gestures.move(finger(2, 220, 0));
    expect(actions).toEqual(['pan 0 0', 'dolly 1.21', 'pan 0 0', 'dolly 1.02']);
  });

  it('with one finger still follows the other at each of its steps', () => {
    gestures.move(finger(2, 220, 0));
    gestures.move(finger(2, 240, 0));
    expect(actions).toEqual(['pan 10 0', 'dolly 1.21']);
  });

  it('waits at most two frames for the other finger', () => {
    gestures.move(finger(2, 220, 0, 10));
    gestures.tick(30);
    expect(actions).toEqual([]);
    gestures.tick(50);
    expect(actions).toEqual(['pan 10 0', 'dolly 1.21']);
  });

  it('takes one finger twice before the other as two steps', () => {
    gestures.move(finger(1, 90, 0));
    gestures.move(finger(1, 80, 0));
    gestures.move(finger(2, 210, 0));
    gestures.move(finger(2, 220, 0));
    gestures.up(finger(2, 220, 0));
    expect(actions).toEqual(['pan -5 0', 'dolly 0.63', 'pan 0 0', 'dolly 1.11', 'pan 5 0', 'dolly 0.49']);
  });

  it('is not held back by a third finger resting on the glass', () => {
    gestures.down(finger(3, 300, 300));
    gestures.move(finger(3, 310, 300));
    expect(actions).toEqual([]);
    gestures.move(finger(1, 90, 0));
    gestures.move(finger(2, 210, 0));
    expect(actions).toEqual(['pan 0 0', 'dolly 1.21']);
  });

  it('drops a waiting step when the browser takes a finger away', () => {
    gestures.move(finger(2, 220, 0));
    gestures.cancel(2);
    gestures.tick(1_000);
    expect(actions).toEqual([]);
  });
});
