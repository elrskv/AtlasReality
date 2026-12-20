import { describe, expect, it } from 'vitest';
import { DOUBLE_TAP_MS, Gestures, type Controls, type PointerSample } from './input';
import { GestureGate } from './inputGate';
import { RevealGate } from '../reveal/revealGate';

const finger = (id: number, x: number, y: number, time: number): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

/**
 * Controls that log what the gestures ask of them. `opens` — a tap there would open the card; `acts` — what the
 * double tap answers (true: it acted).
 */
function make(opens = false, acts = true): { calls: string[]; gestures: Gestures } {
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
    opensCard: () => opens,
    doubleTap: (x, y, kind) => {
      calls.push(`double ${String(x)} ${String(y)} ${kind}`);
      return acts;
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

describe('a finger tap that would open the card', () => {
  it('waits as a click does, and acts once no second tap can follow', () => {
    const { calls, gestures } = make(true);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.tick(50 + DOUBLE_TAP_MS);
    expect(calls).toEqual([]);
    gestures.tick(50 + DOUBLE_TAP_MS + 1);
    expect(calls).toEqual(['tap 10 10 touch']);
  });

  it('is replaced by the double tap: the second tap never reaches the card as a tap', () => {
    const { calls, gestures } = make(true);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    gestures.tick(2_000);
    expect(calls).toEqual(['double 10 10 touch']);
  });
});

describe('a double tap that did not act', () => {
  it('leaves the second tap a single tap at its own point', () => {
    const { calls, gestures } = make(false, false);
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.down(finger(3, 20, 10, 150));
    gestures.up(finger(3, 20, 10, 200));
    expect(calls).toEqual(['tap 10 10 touch', 'double 10 10 touch', 'tap 20 10 touch']);
  });
});

describe('a double tap across the reveal', () => {
  it('is a single tap when the reveal changed phase between the taps', () => {
    const calls: string[] = [];
    const gate = new RevealGate();
    const controls: Controls = {
      hold: () => undefined,
      rotate: () => undefined,
      pan: () => undefined,
      dolly: () => undefined,
      tap: (x) => {
        calls.push(`tap ${String(x)}`);
      },
      hover: () => undefined,
      unhover: () => undefined,
      openCard: () => undefined,
      mark: () => undefined,
      doubleTap: () => {
        calls.push('double');
        return true;
      },
      back: () => undefined,
    };
    const gestures = new Gestures(controls, new GestureGate(gate, () => true));
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gate.set('approach');
    gate.set('idle');
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    expect(calls).toEqual(['tap 10', 'tap 12']);
  });

  it('is forgotten by a lost focus', () => {
    const { calls, gestures } = make();
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.cancelAll();
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    expect(calls).toEqual(['tap 10 10 touch', 'tap 12 10 touch']);
  });
});
