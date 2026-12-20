import { beforeEach, describe, expect, it } from 'vitest';
import type { RevealPhase } from '../reveal/answerReveal';
import { DOUBLE_TAP_MS, Gestures, LONG_PRESS_MS, type Controls, type PointerSample } from './input';
import { GestureGate } from './inputGate';
import { RevealGate } from '../reveal/revealGate';
import { skyTakesKey } from './keyTarget';

class Recorder implements Controls {
  readonly calls: string[] = [];
  hold(held: boolean): void {
    this.calls.push(`hold ${String(held)}`);
  }
  rotate(): void {
    this.calls.push('rotate');
  }
  pan(): void {
    this.calls.push('pan');
  }
  dolly(): void {
    this.calls.push('dolly');
  }
  tap(...[x, , kind]: [number, number, string]): void {
    this.calls.push(`tap ${String(x)} ${kind}`);
  }
  hover(): void {
    this.calls.push('hover');
  }
  unhover(): void {
    this.calls.push('unhover');
  }
  openCard(): void {
    this.calls.push('card');
  }
  back(): void {
    this.calls.push('back');
  }
  doubleTap(): boolean {
    this.calls.push('double');
    return true;
  }
  mark(): void {
    this.calls.push('mark');
  }
  get actions(): string[] {
    return this.calls.filter((c) => !c.startsWith('hold') && c !== 'mark');
  }
}

const mouse = (x: number, time: number, buttons = 1, button = 0): PointerSample => ({
  id: 1,
  kind: 'mouse',
  x,
  y: 0,
  time,
  buttons,
  button,
});
const finger = (id: number, x: number, time: number): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y: 0,
  time,
  buttons: 1,
  button: 0,
});

let controls: Recorder;
let gate: RevealGate;
let skips: number;
let gestures: Gestures;

const phase = (value: RevealPhase): void => {
  gate.set(value);
};

beforeEach(() => {
  controls = new Recorder();
  gate = new RevealGate();
  skips = 0;
  gestures = new Gestures(
    controls,
    new GestureGate(gate, () => {
      skips += 1;
      return true;
    }),
  );
});

describe('the gestures during the reveal', () => {
  it('a click in the gather skips at once, with no double-click wait, and does nothing else', () => {
    phase('gather');
    gestures.down(mouse(10, 0));
    gestures.up(mouse(10, 30, 0));
    expect(skips).toBe(1);
    gestures.tick(10_000);
    expect(controls.actions).toEqual([]);
  });

  it('a tap of a finger in the parting skips and flies nowhere', () => {
    phase('parting');
    gestures.down(finger(1, 10, 0));
    gestures.up(finger(1, 10, 30));
    expect(skips).toBe(1);
    expect(controls.actions).toEqual([]);
  });

  it('a drag, a pinch, the wheel, hover and a right click do not skip and do not move the sky', () => {
    phase('gather');
    gestures.down(mouse(10, 0));
    gestures.move(mouse(80, 10));
    gestures.up(mouse(80, 20, 0));
    gestures.wheel(-100);
    gestures.move(mouse(30, 30, 0));
    gestures.down(finger(2, 10, 40));
    gestures.down(finger(3, 90, 41));
    gestures.move(finger(3, 150, 50));
    gestures.move(finger(2, -50, 51));
    gestures.up(finger(3, 150, 60));
    gestures.up(finger(2, -50, 61));
    // A right click and a middle click.
    gestures.down(mouse(10, 70, 2, 2));
    gestures.up(mouse(10, 80, 0, 2));
    gestures.down(mouse(10, 90, 4, 1));
    gestures.up(mouse(10, 100, 0, 1));
    expect(skips).toBe(0);
    expect(controls.actions).toEqual([]);
  });

  it('a right click does not use up the skip of the left click after it', () => {
    phase('gather');
    gestures.down(mouse(10, 0, 2, 2));
    gestures.up(mouse(10, 10, 0, 2));
    gestures.down(mouse(10, 20));
    gestures.up(mouse(10, 30, 0));
    expect(skips).toBe(1);
  });

  it('in the approach even a tap is absorbed and skips nothing', () => {
    phase('approach');
    gestures.down(mouse(10, 0));
    gestures.up(mouse(10, 30, 0));
    expect(skips).toBe(0);
    expect(controls.actions).toEqual([]);
  });

  it('Space, Enter and Escape skip in the gather; other keys are absorbed; Tab is the page’s', () => {
    phase('gather');
    expect(gestures.key('Space')).toBe(true);
    expect(gestures.key('Enter')).toBe(true);
    expect(gestures.key('Escape')).toBe(true);
    // Each key is its own press (the latch is by code); the real skip does nothing once the reveal has moved on.
    expect(skips).toBe(3);
    expect(gestures.key('KeyW')).toBe(true);
    expect(gestures.key('Tab')).toBe(false);
    expect(controls.actions).toEqual([]);
  });

  it('a key held into the end of the reveal stays absorbed until it is let go', () => {
    phase('gather');
    gestures.key('Enter');
    phase('done');
    expect(gestures.key('Enter', true)).toBe(true);
    expect(controls.actions).toEqual([]);
    expect(gestures.keyUp('Enter')).toBe(true);
    expect(gestures.key('Enter')).toBe(true);
    expect(controls.actions).toEqual(['card']);
  });

  it('a single click a moment before the end of the reveal is dropped, not flown', () => {
    gestures.down(mouse(10, 0));
    gestures.up(mouse(10, 30, 0));
    phase('gather');
    phase('done');
    gestures.tick(DOUBLE_TAP_MS + 100);
    expect(controls.actions).not.toContain('tap 10 mouse');
  });

  it('a press begun in the reveal does not act when the reveal ends under the finger', () => {
    phase('approach');
    gestures.down(mouse(10, 0));
    phase('done');
    gestures.up(mouse(10, 30, 0));
    gestures.tick(10_000);
    expect(controls.actions).toEqual([]);
    gestures.down(mouse(20, 11_000));
    gestures.up(mouse(20, 11_030, 0));
    gestures.tick(20_000);
    expect(controls.actions).toEqual(['tap 20 mouse']);
  });

  it('everything passes outside the reveal', () => {
    phase('held');
    expect(gestures.key('KeyW')).toBe(true);
    gestures.wheel(-100);
    expect(controls.actions).toEqual(['dolly', 'dolly']);
    expect(gestures.revealing).toBe(false);
  });

  it('two taps of a finger far apart in time or place are two taps', () => {
    gestures.down(finger(2, 10, 0));
    gestures.up(finger(2, 10, 50));
    gestures.down(finger(3, 12, 1_000));
    gestures.up(finger(3, 12, 1_050));
    gestures.down(finger(4, 200, 1_100));
    gestures.up(finger(4, 200, 1_150));
    expect(controls.actions).toEqual(['tap 10 touch', 'tap 12 touch', 'tap 200 touch']);
  });

  it('a finger held on the sky opens no card: the long press is the mouse’s and the pen’s', () => {
    gestures.down(finger(2, 10, 0));
    gestures.tick(LONG_PRESS_MS + 100);
    gestures.up(finger(2, 10, LONG_PRESS_MS + 200));
    expect(controls.actions).toEqual(['tap 10 touch']);
    gestures.down({ ...finger(5, 30, 5_000), kind: 'pen' });
    gestures.tick(5_000 + LONG_PRESS_MS);
    expect(controls.actions.at(-1)).toBe('card');
  });

  it('a button’s own keys go to the sky while the reveal is on, and not otherwise', () => {
    const button = { kind: 'button', inWindow: false } as const;
    expect(skyTakesKey(button, 'Space')).toBe(false);
    expect(skyTakesKey(button, 'Space', true)).toBe(true);
    expect(skyTakesKey({ kind: 'field', inWindow: false }, 'Space', true)).toBe(false);
  });
});
