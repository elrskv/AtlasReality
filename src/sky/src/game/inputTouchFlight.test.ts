import { describe, expect, it } from 'vitest';
import { DOUBLE_TAP_MS, Gestures, type Controls, type PointerSample } from './input';

const finger = (id: number, x: number, y: number, time: number): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

/** Controls that log; `flying` is whether a tap now would fly (the star under the finger is named already). */
function make(flying: boolean): { calls: string[]; gestures: Gestures } {
  const calls: string[] = [];
  const controls: Controls = {
    hold: () => undefined,
    rotate: () => undefined,
    pan: () => undefined,
    dolly: () => undefined,
    tap: (x, y, kind) => {
      calls.push(`tap ${String(x)} ${String(y)} ${kind}`);
    },
    flies: () => flying,
    hover: () => undefined,
    unhover: () => undefined,
    openCard: () => undefined,
    mark: () => undefined,
    doubleTap: (x, y) => {
      calls.push(`double ${String(x)} ${String(y)}`);
    },
    back: () => undefined,
  };
  return { calls, gestures: new Gestures(controls) };
}

describe('a finger tap that would fly (off scheme 3, the star is named already)', () => {
  it('waits for a second tap: a double tap opens the card and the flight never starts', () => {
    const { calls, gestures } = make(true);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    expect(calls).toEqual([]);
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    gestures.tick(1000);
    expect(calls).toEqual(['double 10 10']);
  });

  it('flies once no second tap can follow', () => {
    const { calls, gestures } = make(true);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.tick(50 + DOUBLE_TAP_MS);
    expect(calls).toEqual([]);
    gestures.tick(51 + DOUBLE_TAP_MS);
    expect(calls).toEqual(['tap 10 10 touch']);
  });

  it('names at once when it would not fly: the first tap of a double tap still taps', () => {
    const { calls, gestures } = make(false);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    expect(calls).toEqual(['tap 10 10 touch']);
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    expect(calls).toEqual(['tap 10 10 touch', 'double 10 10']);
  });
});
