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

/** Controls that log what the gestures ask of them. */
function make(): { calls: string[]; gestures: Gestures } {
  const calls: string[] = [];
  const controls: Controls = {
    hold: () => undefined,
    rotate: () => undefined,
    pan: () => undefined,
    dolly: () => undefined,
    tap: (x, y, kind) => {
      calls.push(`tap ${String(x)} ${String(y)} ${kind}`);
    },
    hover: () => undefined,
    unhover: () => undefined,
    openCard: () => undefined,
    mark: () => undefined,
    doubleTap: (x, y, kind) => {
      calls.push(`double ${String(x)} ${String(y)} ${kind}`);
    },
    back: () => undefined,
  };
  return { calls, gestures: new Gestures(controls) };
}

describe('a finger tap (§175)', () => {
  it('acts at once, with no waiting for a second tap', () => {
    const { calls, gestures } = make();
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    expect(calls).toEqual(['tap 10 10 touch']);
    gestures.tick(50 + DOUBLE_TAP_MS + 1);
    expect(calls).toEqual(['tap 10 10 touch']);
  });

  it('a second tap close by is a double tap at the first one, after the first tap acted', () => {
    const { calls, gestures } = make();
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    gestures.tick(1000);
    expect(calls).toEqual(['tap 10 10 touch', 'double 10 10 touch']);
  });

  it('a second tap too late is a tap of its own', () => {
    const { calls, gestures } = make();
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.down(finger(3, 12, 10, 50 + DOUBLE_TAP_MS + 100));
    gestures.up(finger(3, 12, 10, 50 + DOUBLE_TAP_MS + 150));
    expect(calls).toEqual(['tap 10 10 touch', 'tap 12 10 touch']);
  });
});
