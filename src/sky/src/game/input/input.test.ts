import { beforeEach, describe, expect, it } from 'vitest';
import {
  DOUBLE_TAP_MS,
  Gestures,
  isTouchpadPinch,
  LONG_PRESS_MS,
  type Controls,
  type PointerSample,
} from './input';

class Recorder implements Controls {
  readonly calls: string[] = [];
  hold(held: boolean): void {
    this.calls.push(`hold ${String(held)}`);
  }
  rotate(dx: number, dy: number): void {
    this.calls.push(`rotate ${String(dx)} ${String(dy)}`);
  }
  pan(dx: number, dy: number): void {
    this.calls.push(`pan ${String(dx)} ${String(dy)}`);
  }
  dolly(amount: number): void {
    this.calls.push(`dolly ${amount.toFixed(2)}`);
  }
  tap(x: number, y: number, kind: string): void {
    this.calls.push(`tap ${String(x)} ${String(y)} ${kind}`);
  }
  hover(x: number, y: number): void {
    this.calls.push(`hover ${String(x)} ${String(y)}`);
  }
  unhover(): void {
    this.calls.push('unhover');
  }
  openCard(at: { x: number; y: number } | null): void {
    this.calls.push(at === null ? 'card here' : `card ${String(at.x)} ${String(at.y)}`);
  }
  back(): void {
    this.calls.push('back');
  }
  doubleTap(x: number, y: number): boolean {
    this.calls.push(`double ${String(x)} ${String(y)}`);
    return true;
  }
  /** Calls other than holding. */
  mark(x: number, y: number): void {
    this.calls.push(`mark ${String(x)} ${String(y)}`);
  }
  get actions(): string[] {
    return this.calls.filter((c) => !c.startsWith('hold') && !c.startsWith('mark'));
  }
}

const mouse = (x: number, y: number, time = 0, buttons = 1, button = 0): PointerSample => ({
  id: 1,
  kind: 'mouse',
  x,
  y,
  time,
  buttons,
  button,
});
const finger = (id: number, x: number, y: number, time = 0): PointerSample => ({
  id,
  kind: 'touch',
  x,
  y,
  time,
  buttons: 1,
  button: 0,
});

let controls: Recorder;
let gestures: Gestures;
beforeEach(() => {
  controls = new Recorder();
  gestures = new Gestures(controls);
});

describe('mouse', () => {
  it('a click holds the sky meanwhile and taps once no second click can follow', () => {
    gestures.down(mouse(10, 10));
    gestures.up(mouse(11, 10, 100, 0));
    gestures.tick(100 + DOUBLE_TAP_MS);
    expect(controls.calls).toEqual(['hold true', 'mark 11 10', 'hold false']);
    gestures.tick(101 + DOUBLE_TAP_MS);
    expect(controls.calls).toEqual(['hold true', 'mark 11 10', 'hold false', 'tap 11 10 mouse']);
  });

  it('a left drag turns the sky and does not tap', () => {
    gestures.down(mouse(10, 10));
    gestures.move(mouse(30, 10));
    gestures.move(mouse(35, 12));
    gestures.up(mouse(35, 12, 100, 0));
    expect(controls.actions).toEqual(['rotate 20 0', 'rotate 5 2']);
  });

  it('a right drag, alone or with left, moves the sky (§61)', () => {
    gestures.down(mouse(10, 10, 0, 2, 2));
    gestures.move(mouse(30, 10, 10, 2));
    gestures.move(mouse(30, 20, 20, 3));
    gestures.up(mouse(30, 20, 30, 0, 2));
    expect(controls.actions).toEqual(['pan 20 0', 'pan 0 10']);
  });

  it('a right click without moving opens the card', () => {
    gestures.down(mouse(10, 10, 0, 2, 2));
    gestures.up(mouse(10, 10, 50, 0, 2));
    expect(controls.actions).toEqual(['card 10 10']);
  });

  it('a double click opens the card where it began and does not tap', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.up(mouse(10, 10, 50, 0));
    gestures.down(mouse(12, 10, 150));
    gestures.up(mouse(12, 10, 200, 0));
    gestures.tick(2_000);
    expect(controls.actions).toEqual(['double 10 10']);
  });

  it('two clicks 300 ms apart are still a double click', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.up(mouse(10, 10, 20, 0));
    gestures.tick(200);
    gestures.down(mouse(10, 10, 300));
    gestures.up(mouse(10, 10, 320, 0));
    gestures.tick(2_000);
    expect(controls.actions).toEqual(['double 10 10']);
  });

  it('a click elsewhere soon after lets the first click tap', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.up(mouse(10, 10, 50, 0));
    gestures.down(mouse(200, 10, 150));
    gestures.up(mouse(200, 10, 200, 0));
    gestures.cancelAll();
    gestures.tick(2_000);
    expect(controls.actions).toEqual(['tap 10 10 mouse']);
  });

  it('two slow clicks are two taps', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.up(mouse(10, 10, 50, 0));
    gestures.down(mouse(10, 10, 1_000));
    gestures.up(mouse(10, 10, 1_050, 0));
    gestures.tick(2_000);
    expect(controls.actions).toEqual(['tap 10 10 mouse', 'tap 10 10 mouse']);
  });

  it('a long press opens the card once and does not tap', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.tick(LONG_PRESS_MS - 1);
    gestures.tick(LONG_PRESS_MS);
    gestures.tick(LONG_PRESS_MS + 100);
    gestures.up(mouse(10, 10, LONG_PRESS_MS + 200, 0));
    expect(controls.actions).toEqual(['card 10 10']);
  });

  it('two quick taps of a finger are a tap and a double tap: the card opens (§171)', () => {
    gestures.down(finger(2, 10, 10, 0));
    gestures.up(finger(2, 10, 10, 50));
    gestures.down(finger(3, 12, 10, 150));
    gestures.up(finger(3, 12, 10, 200));
    expect(controls.actions).toEqual(['tap 10 10 touch', 'double 10 10']);
  });

  it('a mouse click then a touch tap are not a double tap', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.up(mouse(10, 10, 50, 0));
    gestures.down(finger(2, 10, 10, 100));
    gestures.up(finger(2, 10, 10, 150));
    expect(controls.actions).toEqual(['tap 10 10 mouse', 'tap 10 10 touch']);
  });

  it('after a long press, moving does not turn the sky', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.tick(LONG_PRESS_MS);
    gestures.move(mouse(80, 10, LONG_PRESS_MS + 10));
    gestures.up(mouse(80, 10, LONG_PRESS_MS + 20, 0));
    expect(controls.actions).toEqual(['card 10 10']);
  });

  it('a middle drag moves the sky; a middle or side click does nothing', () => {
    gestures.down(mouse(10, 10, 0, 4, 1));
    gestures.move(mouse(30, 10, 10, 4, 1));
    gestures.up(mouse(30, 10, 20, 0, 1));
    gestures.down(mouse(10, 10, 1_000, 4, 1));
    gestures.up(mouse(10, 10, 1_050, 0, 1));
    gestures.down(mouse(10, 10, 2_000, 8, 3));
    gestures.up(mouse(10, 10, 2_050, 0, 3));
    expect(controls.actions).toEqual(['pan 20 0']);
  });

  it('a press whose release was missed ends when the mouse moves with no button', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.move(mouse(60, 10, 10, 0));
    gestures.move(mouse(90, 10, 20, 0));
    expect(controls.calls).toEqual(['hold true', 'hold false', 'hover 60 10', 'hover 90 10']);
  });

  it('losing the window ends every press with no action', () => {
    gestures.down(finger(1, 0, 0));
    gestures.down(finger(2, 50, 0));
    gestures.cancelAll();
    gestures.up(finger(1, 0, 0, 10));
    expect(controls.calls).toEqual(['hold true', 'hold false']);
  });

  it('a drag is never a long press', () => {
    gestures.down(mouse(10, 10, 0));
    gestures.move(mouse(40, 10, 10));
    gestures.tick(LONG_PRESS_MS * 2);
    expect(controls.actions).toEqual(['rotate 30 0']);
  });

  it('a mouse leaving the sky (onto a panel) hovers nothing; a finger leaving keeps the named way (BUG-015)', () => {
    gestures.move(mouse(5, 6, 0, 0));
    gestures.leave(mouse(5, 6, 10, 0));
    gestures.leave({ ...finger(9, 1, 20), buttons: 0 });
    expect(controls.actions).toEqual(['hover 5 6', 'unhover']);
  });

  it('moving with no button held hovers', () => {
    gestures.move(mouse(5, 6, 0, 0));
    gestures.move({ ...finger(9, 1, 1), buttons: 0 });
    expect(controls.actions).toEqual(['hover 5 6']);
  });

  it('the wheel goes nearer and farther, a step at most so far', () => {
    gestures.wheel(-100);
    gestures.wheel(100_000);
    expect(controls.actions).toEqual(['dolly 1.00', 'dolly -3.00']);
  });

  it('a touchpad pinch (the wheel with ctrl) goes as far as a pinch of two fingers', () => {
    // A browser sends a pinch that doubles the scale as small ctrl-wheel steps adding up to −100·ln 2 pixels.
    for (let i = 0; i < 10; i += 1) gestures.wheel((-100 * Math.LN2) / 10, true);
    const total = controls.actions.reduce((sum, action) => sum + Number(action.split(' ')[1]), 0);
    expect(total).toBeCloseTo(4.6, 1);
  });

  it('a ctrl-wheel is a pinch only in small pixel steps: a mouse notch with ctrl held stays a notch', () => {
    expect(isTouchpadPinch({ ctrlKey: true, deltaMode: 0, deltaY: -7 })).toBe(true);
    expect(isTouchpadPinch({ ctrlKey: true, deltaMode: 0, deltaY: 100 })).toBe(false);
    expect(isTouchpadPinch({ ctrlKey: true, deltaMode: 1, deltaY: -3 })).toBe(false);
    expect(isTouchpadPinch({ ctrlKey: false, deltaMode: 0, deltaY: -7 })).toBe(false);
  });

  it('a mouse wheel notch is not a pinch', () => {
    gestures.wheel(-100, false);
    expect(controls.actions).toEqual(['dolly 1.00']);
  });

  it('a lifted button that was never pressed does nothing', () => {
    gestures.up(mouse(1, 1));
    expect(controls.calls).toEqual([]);
  });
});

describe('touch', () => {
  it('one finger turns; a tap taps as touch', () => {
    gestures.down(finger(1, 10, 10));
    gestures.move(finger(1, 15, 10));
    gestures.move(finger(1, 40, 10));
    gestures.up(finger(1, 40, 10, 100));
    gestures.down(finger(2, 50, 50, 1_000));
    gestures.up(finger(2, 52, 50, 1_050));
    // The first 5 pixels are within the slop: a finger that barely moved still taps.
    expect(controls.actions).toEqual(['rotate 25 0', 'tap 52 50 touch']);
  });

  it('two fingers move and pinch, and the finger left goes on turning without a jump', () => {
    gestures.down(finger(1, 0, 0));
    gestures.down(finger(2, 100, 0));
    gestures.move(finger(2, 200, 0));
    // One finger's step waits for the other's (BUG-005); letting go takes it.
    expect(controls.actions).toEqual([]);
    gestures.up(finger(2, 200, 0, 50));
    expect(controls.actions).toEqual(['pan 50 0', 'dolly 4.60']);
    gestures.move(finger(1, 10, 0, 60));
    expect(controls.actions.at(-1)).toBe('rotate 10 0');
    gestures.up(finger(1, 10, 0, 70));
    expect(controls.calls.filter((c) => c.startsWith('tap'))).toEqual([]);
    expect(controls.calls.at(-1)).toBe('hold false');
  });

  it('a cancelled finger does nothing', () => {
    gestures.down(finger(1, 0, 0));
    gestures.cancel(1);
    gestures.cancel(1);
    expect(controls.calls).toEqual(['hold true', 'hold false']);
  });
});

describe('keys', () => {
  it('drive the camera and the journey', () => {
    for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'Escape', 'Enter']) {
      expect(gestures.key(code)).toBe(true);
    }
    expect(controls.actions).toEqual([
      'dolly 0.60',
      'dolly -0.60',
      'pan 40 0',
      'pan -40 0',
      'pan 0 40',
      'pan 0 -40',
      'back',
      'card here',
    ]);
  });

  it('act once on a held Escape or Enter, but repeat moves', () => {
    expect(gestures.key('Escape', true)).toBe(true);
    expect(gestures.key('Enter', true)).toBe(true);
    expect(gestures.key('KeyW', true)).toBe(true);
    expect(controls.actions).toEqual(['dolly 0.60']);
  });

  it('leave other keys to the page', () => {
    expect(gestures.key('KeyQ')).toBe(false);
    expect(controls.calls).toEqual([]);
  });
});
