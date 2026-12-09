// What a window that holds the keys does (card, answer): focus goes into it and returns where it was,
// Escape closes it, Tab stays inside it. Its keys never reach the sky behind (spec F001, «Поведение»).

import { useEffect, useState } from 'preact/hooks';

const FOCUSABLE = 'button:not([disabled]), textarea:not([disabled])';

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
  // Read while the window renders for the first time: the opener has the focus still, and is not inert yet.
  const [opener] = useState(() => document.activeElement);
  useEffect(() => {
    if (where === 'self') root.current?.focus();
    else root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (event: KeyboardEvent): void => {
      const inside = root.current;
      // A window under another one (the answer under the card) leaves the keys to the one above.
      if (inside === null || inside.closest('[inert]') !== null) return;
      if (blocking) event.stopPropagation();
      // A click on the window's own text leaves the focus on the page; elsewhere the focus is another's.
      const focus = document.activeElement;
      if (focus !== null && focus !== document.body && !inside.contains(focus)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...inside.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      if (first === undefined || last === undefined) return;
      const edge = event.shiftKey ? first : last;
      if (focus === edge || focus === inside || !inside.contains(focus)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // The layer under the window is still inert while this runs: the focus goes back once it is not.
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      });
    };
  }, [root, close, blocking, where, opener]);
}
