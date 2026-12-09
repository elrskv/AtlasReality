// Whose a key is: the sky's or the element that has the focus. The engine reads the element; the rule is
// here, where it can be tested without a page.

/** What has the focus when a key is pressed. */
export interface KeyTarget {
  /** `sky`: the page or the canvas; `field`: a place to type in; `button`: a button; `other`: anything else. */
  readonly kind: 'sky' | 'field' | 'button' | 'other';
  /** It stands inside a window or the question field, which handle their own keys. */
  readonly inWindow: boolean;
}

/** The keys a focused button presses itself with. */
const BUTTON_KEYS: ReadonlySet<string> = new Set(['Enter', 'NumpadEnter', 'Space']);

/**
 * Whether the key `code` moves the sky. A button of the sky («Назад», ⌖, a way) keeps the focus after a
 * click, so every key but its own still moves the sky; a field types, and a window or the question field
 * keeps all its keys.
 */
export function skyTakesKey(target: KeyTarget, code: string): boolean {
  if (target.kind === 'sky') return true;
  if (target.kind !== 'button' || target.inWindow) return false;
  return !BUTTON_KEYS.has(code);
}
