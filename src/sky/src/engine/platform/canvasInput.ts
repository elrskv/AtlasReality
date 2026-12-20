// The browser's events on the sky's canvas, handed to the game's gestures (`game/input.ts`) in its own
// words: pointer samples in CSS pixels from the canvas's top left, wheel steps, key codes. The page's own
// reactions — the context menu, scrolling, text selection — are switched off over the sky.

import { isTouchpadPinch, type Gestures, type PointerKind, type PointerSample } from '../../game/input/input';
import { skyTakesKey, type KeyTarget } from '../../game/input/keyTarget';

const KINDS: readonly PointerKind[] = ['mouse', 'touch', 'pen'];

/** The browser's `button` of the middle button: its press would start the page's autoscroll. */
const MIDDLE_BUTTON = 1;
/** Pixels in a line of the wheel, when the browser counts the wheel in lines (Firefox). */
const WHEEL_LINE_PIXELS = 16;

export class CanvasInput {
  private readonly abort = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gestures: Gestures,
  ) {
    this.on('pointerdown', (e) => {
      if (e.button === MIDDLE_BUTTON) e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      gestures.down(this.sample(e));
    });
    this.on('pointermove', (e) => {
      gestures.move(this.sample(e));
    });
    this.on('pointerup', (e) => {
      gestures.up(this.sample(e));
    });
    // Onto a panel above the sky or out of the page: the canvas hears no more moves (BUG-015).
    this.on('pointerleave', (e) => {
      gestures.leave(this.sample(e));
    });
    this.on('pointercancel', (e) => {
      gestures.cancel(e.pointerId);
    });
    // A press whose release the canvas will never hear: the pointer was taken away.
    this.on('lostpointercapture', (e) => {
      gestures.cancel(e.pointerId);
    });
    this.on('contextmenu', (e) => {
      e.preventDefault();
    });
    // The browser's own click after a finger lifts comes too late: a tap may have opened the card by then, and
    // the click would land on the card's link under the finger and fly (BUG-023). The sky's taps are its own.
    this.on('touchend', (e) => {
      e.preventDefault();
    });
    // Not passive: the page must not scroll or zoom under the wheel.
    this.on('wheel', (e) => {
      e.preventDefault();
      gestures.wheel(this.wheelPixels(e), isTouchpadPinch(e));
    });
    this.listenToWindow();
  }

  private listenToWindow(): void {
    const { signal } = this.abort;
    window.addEventListener(
      'blur',
      () => {
        this.gestures.cancelAll();
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        this.key(e);
      },
      { signal },
    );
    // A key absorbed by the reveal is absorbed to its release too: a button must not act when Space comes up.
    window.addEventListener(
      'keyup',
      (e) => {
        if (this.gestures.keyUp(e.code)) e.preventDefault();
      },
      { signal },
    );
  }

  private on<K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
  ): void {
    this.canvas.addEventListener(type, handler, { signal: this.abort.signal, passive: false });
  }

  dispose(): void {
    this.abort.abort();
  }

  /** A key the sky takes moves it (`game/keyTarget.ts`); a key a window has taken (`preventDefault`) is the window's. */
  private key(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A key that began in the reveal stays the gate's after `done` too: its repeats must not click a button.
    const gates = this.gestures.revealing || this.gestures.holds(e.code);
    if (!skyTakesKey(this.targetOf(e.target), e.code, gates)) return;
    if (this.gestures.key(e.code, e.repeat)) e.preventDefault();
  }

  private targetOf(target: EventTarget | null): KeyTarget {
    if (!(target instanceof HTMLElement) || target === document.body || target === this.canvas)
      return { kind: 'sky', inWindow: false };
    const inWindow = target.closest('[role="dialog"], form') !== null;
    if (target instanceof HTMLButtonElement) return { kind: 'button', inWindow };
    const field =
      target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || target.isContentEditable;
    return { kind: field ? 'field' : 'other', inWindow };
  }

  private wheelPixels(e: WheelEvent): number {
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) return e.deltaY * WHEEL_LINE_PIXELS;
    if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) return e.deltaY * this.canvas.clientHeight;
    return e.deltaY;
  }

  private sample(e: PointerEvent): PointerSample {
    const box = this.canvas.getBoundingClientRect();
    const kind = KINDS.find((k) => k === e.pointerType) ?? 'mouse';
    return {
      id: e.pointerId,
      kind,
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      time: e.timeStamp,
      buttons: e.buttons,
      button: e.button,
    };
  }
}
