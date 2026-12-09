// What a window that holds the keys does (card, answer): focus goes into it and returns where it was,
// Escape closes it, Tab stays inside it. Its keys never reach the sky behind (spec F001, «Поведение»).

import { useEffect } from 'preact/hooks';

const FOCUSABLE = 'button:not([disabled]), textarea:not([disabled])';

/**
 * @param root the window's element
 * @param close what Escape does
 * @param blocking the window covers the sky: every key stays out of it, not only Escape and Tab
 */
export function useModal(root: { current: HTMLElement | null }, close: () => void, blocking: boolean): void {
  useEffect(() => {
    const before = document.activeElement;
    root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (event: KeyboardEvent): void => {
      const inside = root.current;
      if (inside === null) return;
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
      if (focus === edge || !inside.contains(focus)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [root, close, blocking]);
}
