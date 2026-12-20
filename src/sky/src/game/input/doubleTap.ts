// When two clicks or taps make a double: close in time and in place.

/** Two clicks this close in time and place are a double click; a single click waits this long to act. */
export const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PIXELS = 24;

interface Point {
  readonly x: number;
  readonly y: number;
  readonly time: number;
}

/** `second` comes close enough after `first`, in time and in place, to make a double click or tap with it. */
export const follows = (first: Point, second: Point): boolean =>
  second.time - first.time <= DOUBLE_TAP_MS &&
  Math.hypot(second.x - first.x, second.y - first.y) <= DOUBLE_TAP_PIXELS;
