// The browser's events on the sky's canvas, handed to the game's gestures (`game/input.ts`) in its own
// words: pointer samples in CSS pixels from the canvas's top left, wheel steps, key codes. The page's own
// reactions — the context menu, scrolling, text selection — are switched off over the sky.

import type { Gestures, PointerKind, PointerSample } from '../game/input';

const KINDS: readonly PointerKind[] = ['mouse', 'touch', 'pen'];

/** The browser's `button` of the middle button: its press would start the page's autoscroll. */
const MIDDLE_BUTTON = 1;
/** Pixels in a line of the wheel, when the browser counts the wheel in lines (Firefox). */
const WHEEL_LINE_PIXELS = 16;
/** The keys a focused button presses itself with. */
const BUTTON_KEYS: ReadonlySet<string> = new Set(['Enter', 'NumpadEnter', 'Space']);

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
    // Not passive: the page must not scroll or zoom under the wheel.
    this.on('wheel', (e) => {
      e.preventDefault();
      gestures.wheel(this.wheelPixels(e));
    });
    window.addEventListener(
      'blur',
      () => {
        gestures.cancelAll();
      },
      { signal: this.abort.signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        this.key(e);
      },
      { signal: this.abort.signal },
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

  /**
   * Keys move the sky unless something else takes them: a field types, a window holds its keys, a button
   * presses with Enter and Space. A button of the sky («Назад», ⌖, a way) keeps the focus after a click,
   * so every other key still moves the sky. A key a window has taken (`preventDefault`) is the window's.
   */
  private key(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    if (target instanceof HTMLElement && target !== document.body && target !== this.canvas) {
      if (!(target instanceof HTMLButtonElement) || target.closest('[role="dialog"]') !== null) return;
      if (BUTTON_KEYS.has(e.code)) return;
    }
    if (this.gestures.key(e.code, e.repeat)) e.preventDefault();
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
