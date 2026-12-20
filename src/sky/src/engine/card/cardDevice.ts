// The device's side of the card (spec F002): the buzz when a card is ready and whether the page is in front
// of the author, behind the game's ports (frontend standard, section 4).

import type { CardBuzz, FieldFocus, PageSight } from '../../game/core/ports';

/** The buzz when a card is ready, ms (clarification 15). */
const CARD_BUZZ_MS = 40;

export const browserCardBuzz: CardBuzz = {
  buzz: () => {
    // Absent on desktops and in Safari; there a card is ready in silence.
    if ('vibrate' in navigator) navigator.vibrate(CARD_BUZZ_MS);
  },
};

/** The author types in a field: an input, a text area or an editable element has the focus (F002 1.2, 12b). */
export const browserFieldFocus: FieldFocus = {
  inField: () => {
    const active = document.activeElement;
    if (active === null) return false;
    const editable = 'isContentEditable' in active && active.isContentEditable === true;
    if (editable || active.tagName === 'TEXTAREA') return true;
    const type = 'type' in active && typeof active.type === 'string' ? active.type : 'text';
    return active.tagName === 'INPUT' && !NOT_TYPED.has(type);
  },
};

/** Inputs that take no typing: a focus on them does not keep a window shut. */
const NOT_TYPED = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'range',
  'color',
  'file',
  'image',
]);

export const browserPageSight: PageSight = {
  visible: () => document.visibilityState === 'visible',
  onChange: (listener) => {
    document.addEventListener('visibilitychange', listener);
    return () => {
      document.removeEventListener('visibilitychange', listener);
    };
  },
};
