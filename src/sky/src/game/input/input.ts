// Input (task T16; frontend standard, «Ввод»): mouse, touch and keys become the same actions of the game,
// so the rules never know what was pressed. Left drag or one finger turns the sky; right drag, alone or
// with left, or two fingers move it (§61); wheel, pinch, W and S go nearer and farther; a click or a tap
// acts on what is under it; a double click, a mouse long press or a right click opens the card; a finger's
// double tap flies (§175). A mouse click acts only when no second click follows: a double click on another
// star opens its card without flying there (spec F001, «Что входит», 6). A finger's tap that would open the
// card waits the same way; one that only names acts at once.

import { DOUBLE_TAP_MS, follows } from './doubleTap';
import type { GestureGate } from './inputGate';

export { DOUBLE_TAP_MS };

export type PointerKind = 'mouse' | 'touch' | 'pen';

/** A pointer event in screen pixels, as the browser gives it. */
export interface PointerSample {
  readonly id: number;
  readonly kind: PointerKind;
  readonly x: number;
  readonly y: number;
  /** `performance.now()`, ms. */
  readonly time: number;
  /** Mouse buttons held, as the browser's `buttons` mask: 1 left, 2 right. */
  readonly buttons: number;
  /** The button that changed, as the browser's `button`: 0 left, 2 right. */
  readonly button: number;
}

/** What the input asks the game to do. */
export interface Controls {
  /** The hand took (`true`) or let go of the sky. */
  hold(held: boolean): void;
  rotate(dx: number, dy: number): void;
  pan(dx: number, dy: number): void;
  /** Nearer when `amount` > 0. */
  dolly(amount: number): void;
  /** A click or tap at a point: a click flies there; a finger names it (on the current star, opens the card). */
  tap(x: number, y: number, kind: PointerKind): void;
  /** A finger's tap here, marked, would open a card: it waits for a second tap as a click does. */
  opensCard?(x: number, y: number): boolean;
  /** The mouse is over a point with no button held. */
  hover(x: number, y: number): void;
  /** The mouse left the sky (onto a panel or out of the page): it is over nothing. */
  unhover(): void;
  /** Open the card of what is at the point; `null` — of the current star. */
  openCard(at: { readonly x: number; readonly y: number } | null): void;
  /** A click or tap was let go here: take what is under it now, for the tap or double tap that follows. */
  mark(x: number, y: number, kind: PointerKind): void;
  /**
   * The second of a double click or tap, on what the first was on: a click opens its card, a finger flies (§175).
   * `false` — the first was on nothing and it did not act: a finger's second tap is then a single tap.
   */
  doubleTap(x: number, y: number, kind: PointerKind): boolean;
  back(): void;
}

/** The controls while the reveal absorbs the input: nothing happens. */
const ABSORBED: Controls = {
  hold: () => undefined,
  rotate: () => undefined,
  pan: () => undefined,
  dolly: () => undefined,
  tap: () => undefined,
  hover: () => undefined,
  unhover: () => undefined,
  openCard: () => undefined,
  mark: () => undefined,
  doubleTap: () => false,
  back: () => undefined,
};

/** Movement under this many pixels is still a press, not a drag. */
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;
/** A press held this long without moving opens the card (probe 015). */
export const LONG_PRESS_MS = 500;
/** Pixels of wheel per unit of dolly; one wheel event moves at most this many units. */
const WHEEL_PIXELS = 100;
const WHEEL_MAX = 3;
/** Dolly per doubling of the distance between two fingers. */
const PINCH_GAIN = 4.6;
/** Pixels of a ctrl-wheel (a touchpad pinch) per unit of dolly: a doubling of its scale is 100·ln 2 pixels. */
const PINCH_WHEEL_PIXELS = (100 * Math.LN2) / PINCH_GAIN;
/** A ctrl-wheel step at least this big, in pixels, is a mouse notch with ctrl held, not a pinch. */
const PINCH_STEP_LIMIT = 50;

/**
 * A browser sends a touchpad pinch as the wheel with ctrl, in small pixel steps. A mouse wheel turned with ctrl
 * held comes in lines (Firefox) or in steps of about 100 pixels: it stays a wheel.
 */
export function isTouchpadPinch(e: {
  readonly ctrlKey: boolean;
  readonly deltaMode: number;
  readonly deltaY: number;
}): boolean {
  return e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < PINCH_STEP_LIMIT;
}
/** A pinch step waits this long for the other finger's step, ms: two frames at 60 per second. */
const PINCH_WAIT_MS = 34;
/** One key press: units of dolly, pixels of move. */
const KEY_DOLLY = 0.6;
const KEY_PAN = 40;
/** The browser's `buttons` bits that move the sky: right (2) and middle (4); `button` codes. */
const MOVE_BUTTONS_MASK = 2 | 4;
const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
/** Keys whose held-down repeat would act many times over: once per press is meant. */
const ONCE_KEYS = new Set(['Escape', 'Enter']);

interface Contact {
  readonly kind: PointerKind;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  x: number;
  y: number;
}

type Mode = 'idle' | 'press' | 'turn' | 'move' | 'pinch' | 'after';

export class Gestures {
  private readonly contacts = new Map<number, Contact>();
  private mode: Mode = 'idle';
  private longPressDone = false;
  /**
   * A click that waits to see whether a second one follows; `kind` — the mouse's click, or a finger's tap that
   * would open a card.
   */
  private pendingClick: { x: number; y: number; time: number; token: number; kind: PointerKind } | null =
    null;
  private pinchSpan = 0;
  /**
   * A pinch moves the camera once per round of both fingers (BUG-005): the browser tells one finger's step
   * after the other's, and taken apart they swing the middle between them back and forth — the view would
   * pan away and back at every step, and near the star in close-up those pans walk the eye round it.
   * `pinchMiddle` — the middle at the last step taken; `pinchMoved` — the fingers that moved since, the
   * first of them at `pinchSince` (ms).
   */
  private readonly pinchMiddle = { x: 0, y: 0 };
  private readonly pinchMoved = new Set<number>();
  private pinchSince = 0;

  /** A finger's tap that a second one may follow (a double tap flies); `token` — the reveal's, as a click's. */
  private lastTouch: { x: number; y: number; time: number; token: number } | null = null;

  /**
   * `gate` — the answer reveal's: while it runs the sky does not move and only a skip acts (`GestureGate`).
   * Without it the input is always free.
   */
  constructor(
    private readonly real: Controls,
    private readonly gate?: GestureGate,
  ) {}

  /** The controls the gestures call: none while the reveal absorbs the input. */
  private get controls(): Controls {
    return this.gate?.absorbing === true ? ABSORBED : this.real;
  }

  down(e: PointerSample): void {
    this.flushClick(e.time);
    this.contacts.set(e.id, { kind: e.kind, startX: e.x, startY: e.y, startTime: e.time, x: e.x, y: e.y });
    if (this.contacts.size === 1) {
      this.gate?.pressBegan(e.kind !== 'mouse' || e.button === LEFT_BUTTON);
      this.mode = 'press';
      this.longPressDone = false;
      this.controls.hold(true);
    } else if (this.contacts.size === 2) {
      this.mode = 'pinch';
      this.pinchSpan = this.span();
      this.middle(this.pinchMiddle);
      this.pinchMoved.clear();
    }
  }

  move(e: PointerSample): void {
    // A mouse with no button held has no press, whatever was missed (a release outside the window).
    if (e.kind === 'mouse' && e.buttons === 0) {
      this.cancel(e.id);
      this.controls.hover(e.x, e.y);
      return;
    }
    const contact = this.contacts.get(e.id);
    // After a long press opened the card, the press only waits to be let go.
    if (contact === undefined || this.longPressDone) return;
    const dx = e.x - contact.x;
    const dy = e.y - contact.y;
    if (this.mode === 'pinch') {
      this.pinch(e.id, e.x, e.y, e.time);
      return;
    }
    contact.x = e.x;
    contact.y = e.y;
    if (this.mode === 'press' && this.beyondSlop(contact)) this.mode = 'turn';
    if (this.mode === 'turn' || this.mode === 'move' || this.mode === 'after') {
      const moving = e.kind === 'mouse' && (e.buttons & MOVE_BUTTONS_MASK) !== 0;
      this.mode = moving ? 'move' : 'turn';
      if (moving) this.controls.pan(dx, dy);
      else this.controls.rotate(dx, dy);
    }
  }

  up(e: PointerSample): void {
    const contact = this.contacts.get(e.id);
    if (contact === undefined) return;
    this.pinchStep();
    this.contacts.delete(e.id);
    if (this.mode === 'press' && !this.longPressDone) this.release(e);
    this.settle();
  }

  /** The browser took the pointer away (a system gesture): no action. */
  cancel(id: number): void {
    if (!this.contacts.delete(id)) return;
    this.settle();
  }

  /**
   * The pointer left the sky. A mouse with no button held is then over nothing, so the way it lit goes out
   * (BUG-015); a finger's way, named by its first tap, stays named.
   */
  leave(e: PointerSample): void {
    if (e.kind === 'mouse' && e.buttons === 0) this.controls.unhover();
  }

  /** The page lost the pointer altogether (the window lost focus): every press ends with no action. */
  cancelAll(): void {
    this.pendingClick = null;
    this.lastTouch = null;
    this.gate?.releaseAll();
    for (const id of [...this.contacts.keys()]) this.cancel(id);
  }

  /** Called every frame: a press held long enough opens the card. */
  tick(now: number): void {
    this.flushClick(now);
    // One finger moves while the other rests: its step is not held back for long.
    if (this.pinchMoved.size > 0 && now - this.pinchSince > PINCH_WAIT_MS) this.pinchStep();
    if (this.mode !== 'press' || this.longPressDone || this.contacts.size !== 1) return;
    const contact = this.contacts.values().next().value;
    // A finger opens the card with a tap on the current star (§175); the long press is the mouse's and the pen's.
    if (contact === undefined || contact.kind === 'touch' || now - contact.startTime < LONG_PRESS_MS) return;
    this.longPressDone = true;
    this.controls.openCard({ x: contact.x, y: contact.y });
  }

  /**
   * The wheel; `pinch` — the wheel came with ctrl, which is how a browser sends a touchpad pinch. Such a pinch
   * scales by e^(−deltaY/100) and goes as far as a pinch of two fingers does on a screen (BUG-011).
   */
  wheel(deltaY: number, pinch = false): void {
    if (this.gate?.wheelBlocked === true) return;
    const pixels = pinch ? PINCH_WHEEL_PIXELS : WHEEL_PIXELS;
    const amount = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, -deltaY / pixels));
    this.controls.dolly(amount);
  }

  /** A key went down; returns whether it is one of the game's (the page should not act on it). */
  key(code: string, repeat = false): boolean {
    // During the reveal Space, Enter and Escape skip it and the game's other keys are absorbed (`GestureGate`).
    if (this.gate?.keyDown(code) === true) return true;
    const c = this.controls;
    if (repeat && ONCE_KEYS.has(code)) return true;
    switch (code) {
      case 'KeyW':
        c.dolly(KEY_DOLLY);
        return true;
      case 'KeyS':
        c.dolly(-KEY_DOLLY);
        return true;
      case 'KeyA':
        c.pan(KEY_PAN, 0);
        return true;
      case 'KeyD':
        c.pan(-KEY_PAN, 0);
        return true;
      case 'KeyR':
        c.pan(0, KEY_PAN);
        return true;
      case 'KeyF':
        c.pan(0, -KEY_PAN);
        return true;
      case 'Escape':
        c.back();
        return true;
      case 'Enter':
        c.openCard(null);
        return true;
      default:
        return false;
    }
  }

  /** A key came up; whether its press was absorbed by the reveal, so that the page must not act on it either. */
  keyUp(code: string): boolean {
    return this.gate?.keyUp(code) ?? false;
  }

  /** The key was pressed in the reveal and is still down: its repeats are the reveal's, not a button's. */
  holds(code: string): boolean {
    return this.gate?.holds(code) ?? false;
  }

  /** The reveal is on: the keys and the buttons of the page are not the sky's to leave alone. */
  get revealing(): boolean {
    return this.gate?.revealing ?? false;
  }

  /** A press ended without moving: a click, a double click, or a right click. */
  private release(e: PointerSample): void {
    if (this.gate?.clicked() === false) return;
    if (e.kind === 'mouse' && e.button === RIGHT_BUTTON) {
      this.controls.openCard({ x: e.x, y: e.y });
      return;
    }
    // The middle button and the side buttons do nothing on a click.
    if (e.kind === 'mouse' && e.button !== LEFT_BUTTON) return;
    if (e.kind === 'touch') {
      this.touchTap(e);
      return;
    }
    if (e.kind !== 'mouse') {
      this.flushClick(Infinity);
      this.controls.tap(e.x, e.y, e.kind);
      return;
    }
    const last = this.pendingClick;
    if (last !== null && follows(last, e)) {
      this.pendingClick = null;
      this.controls.doubleTap(last.x, last.y, 'mouse');
      return;
    }
    this.flushClick(Infinity);
    this.controls.mark(e.x, e.y, 'mouse');
    this.pendingClick = { x: e.x, y: e.y, time: e.time, token: this.gate?.token() ?? 0, kind: 'mouse' };
  }

  /**
   * A finger's tap that only names acts at once; one that would open the card waits as a click does. A second tap
   * close to it flies to what the first was on (§175), marked at the first, for the sky moves (BUG-022); when the
   * first was on nothing, or the reveal came between, the second is a single tap.
   */
  private touchTap(e: PointerSample): void {
    const last = this.lastTouch;
    this.lastTouch = null;
    if (last !== null && follows(last, e) && this.gate?.stale(last.token) !== true) {
      this.pendingClick = null;
      if (this.controls.doubleTap(last.x, last.y, 'touch')) return;
    }
    this.flushClick(Infinity);
    const token = this.gate?.token() ?? 0;
    this.lastTouch = { x: e.x, y: e.y, time: e.time, token };
    this.controls.mark(e.x, e.y, e.kind);
    if (this.controls.opensCard?.(e.x, e.y) !== true) this.controls.tap(e.x, e.y, e.kind);
    else this.pendingClick = { x: e.x, y: e.y, time: e.time, token, kind: 'touch' };
  }

  /** The waiting click acts, once no second click can follow it by `now`; one the reveal has passed over is dropped. */
  private flushClick(now: number): void {
    const click = this.pendingClick;
    if (click === null || now - click.time <= DOUBLE_TAP_MS) return;
    this.pendingClick = null;
    if (this.gate?.stale(click.token) === true) return;
    this.controls.tap(click.x, click.y, click.kind);
  }

  /** After a finger lifts: the hand lets go, or the one finger left goes on turning without a jump. */
  private settle(): void {
    if (this.contacts.size === 0) {
      this.mode = 'idle';
      this.real.hold(false);
      this.gate?.pressEnded();
    } else if (this.mode === 'pinch' || this.mode === 'press') {
      this.mode = 'after';
    }
  }

  /**
   * A finger of a pinch moved at `time`: the camera follows once both fingers of the pinch — the first two
   * down — have, or when this one moves a second time; a third finger only rests.
   */
  private pinch(id: number, x: number, y: number, time: number): void {
    const contact = this.contacts.get(id);
    if (contact === undefined) return;
    if (this.pinchMoved.has(id)) this.pinchStep();
    contact.x = x;
    contact.y = y;
    const [first, second] = this.contacts.keys();
    if (id !== first && id !== second) return;
    if (this.pinchMoved.size === 0) this.pinchSince = time;
    this.pinchMoved.add(id);
    if (this.pinchMoved.size === 2) this.pinchStep();
  }

  /** Move the camera by what the fingers of a pinch did since the last step: the middle pans, the span zooms. */
  private pinchStep(): void {
    if (this.mode !== 'pinch' || this.pinchMoved.size === 0) return;
    this.pinchMoved.clear();
    const before = { x: this.pinchMiddle.x, y: this.pinchMiddle.y };
    this.middle(this.pinchMiddle);
    this.controls.pan(this.pinchMiddle.x - before.x, this.pinchMiddle.y - before.y);
    const span = this.span();
    if (this.pinchSpan > 0 && span > 0) this.controls.dolly(Math.log2(span / this.pinchSpan) * PINCH_GAIN);
    this.pinchSpan = span;
  }

  /** Write the middle between the two fingers into `into`. */
  private middle(into: { x: number; y: number }): void {
    const [a, b] = [...this.contacts.values()];
    if (a === undefined || b === undefined) return;
    into.x = (a.x + b.x) / 2;
    into.y = (a.y + b.y) / 2;
  }

  private span(): number {
    const [a, b] = [...this.contacts.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  }

  private beyondSlop(contact: Contact): boolean {
    const slop = contact.kind === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP;
    return Math.hypot(contact.x - contact.startX, contact.y - contact.startY) > slop;
  }
}
