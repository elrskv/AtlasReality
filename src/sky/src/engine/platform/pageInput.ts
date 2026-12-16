// Any touch of the page by the author: the meter's quiet run (`?meter`) starts over on it.

const EVENTS = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart'] as const;

/** Call `callback` on every pointer, key, wheel or touch event on the page; returns the way to stop. */
export function watchPageInput(target: Window, callback: () => void): () => void {
  for (const type of EVENTS) target.addEventListener(type, callback, { passive: true, capture: true });
  return () => {
    for (const type of EVENTS) target.removeEventListener(type, callback, { capture: true });
  };
}
