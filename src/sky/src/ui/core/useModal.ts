// What a window that holds the keys does (card, answer): focus goes into it and returns where it was,
// Escape closes it. A window that covers the sky (the card) also keeps Tab inside and lets no key reach
// the sky behind (spec F001, «Поведение»).

import { useContext, useEffect, useRef } from 'preact/hooks';
import { InertContext } from './Layer';
import { tabCycle } from './tabCycle';

const FOCUSABLE = 'button:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
/** What stands over a window that covers the sky and belongs to it: the floating line of messages. */
export const ALONGSIDE = '.notice-float';

/** The element takes keys of its own: a field, or anything inside another window. */
const keepsKeys = (element: Element): boolean =>
  element instanceof HTMLTextAreaElement ||
  element instanceof HTMLInputElement ||
  (element instanceof HTMLElement && element.isContentEditable) ||
  element.closest('[role="dialog"]') !== null;

/** What the window does with the keys, and where the focus goes when it opens. */
export interface ModalOptions {
  /** The window covers the sky: every key stays out of it, not only Escape and Tab. */
  readonly blocking: boolean;
  /** `first`: the first button or field inside; `self`: the window itself (it needs `tabIndex={-1}`). */
  readonly focus: 'first' | 'self';
}

/**
 * @param root the window's element
 * @param close what Escape does
 */
export function useModal(
  root: { current: HTMLElement | null },
  close: () => void,
  options: ModalOptions,
): void {
  const { blocking, focus: where } = options;
  // Where the focus was before it came into the window: taken when it comes in, not at the first render —
  // a window that opens under the card gets the focus only after the card closes.
  const opener = useRef<Element | null>(null);
  // A window that opens under another one (an answer that arrives while the card is open) is inert at first.
  const inert = useContext(InertContext);
  // `close` is kept in a ref: a new function from the caller must not re-run the effects below.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  // The focus goes into the window when it opens, and again when the layer it stands in stops being inert.
  useEffect(() => {
    if (inert) return;
    // Once: when the card over this window closes, the focus is on the page, not on the opener.
    if (opener.current === null) opener.current = document.activeElement;
    if (where === 'self') root.current?.focus();
    else root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [root, where, inert]);
  useKeys(root, closeRef, blocking);
  // Only when the window goes away: the focus returns to the opener. The layer under the window is still
  // inert while this runs, so it waits a microtask.
  useEffect(
    () => () => {
      const back = opener.current;
      queueMicrotask(() => {
        if (back instanceof HTMLElement && back.isConnected) back.focus();
      });
    },
    [],
  );
}

/** Escape closes the window; with `blocking`, Tab stays inside it and no key reaches the sky behind. */
function useKeys(
  root: { current: HTMLElement | null },
  close: { current: () => void },
  blocking: boolean,
): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const inside = root.current;
      // A window under another one (the answer under the card) leaves the keys to the one above.
      if (inside === null || inside.closest('[inert]') !== null) return;
      if (blocking) event.stopPropagation();
      // A click on the window's own text leaves the focus on the page, and a click on a button of the sky
      // leaves it on that button: the keys are still the window's. A field or another window keeps its own.
      const focus = document.activeElement;
      if (focus !== null && focus !== document.body && !inside.contains(focus) && keepsKeys(focus)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
        return;
      }
      // Tab stays inside a window that covers the sky; from one that does not, it goes on to the sky's buttons.
      if (event.key !== 'Tab' || !blocking) return;
      // The line of messages floats over the window and is pressed with it open: its buttons are walked too.
      const items = [
        ...inside.querySelectorAll<HTMLElement>(FOCUSABLE),
        ...document.querySelectorAll<HTMLElement>(`${ALONGSIDE} :is(${FOCUSABLE})`),
      ];
      const next = tabCycle(items, focus instanceof HTMLElement ? focus : null, event.shiftKey);
      if (next === null) return;
      event.preventDefault();
      next.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [root, blocking]);
}
