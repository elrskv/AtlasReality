// The device's side of the card (spec F002): the buzz when a card is ready and whether the page is in front
// of the author, behind the game's ports (frontend standard, section 4).

import type { CardBuzz, PageSight } from '../../game/core/ports';

/** The buzz when a card is ready, ms (clarification 15). */
const CARD_BUZZ_MS = 40;

export const browserCardBuzz: CardBuzz = {
  buzz: () => {
    // Absent on desktops and in Safari; there a card is ready in silence.
    if ('vibrate' in navigator) navigator.vibrate(CARD_BUZZ_MS);
  },
};

export const browserPageSight: PageSight = {
  visible: () => document.visibilityState === 'visible',
  onChange: (listener) => {
    document.addEventListener('visibilitychange', listener);
    return () => {
      document.removeEventListener('visibilitychange', listener);
    };
  },
};
