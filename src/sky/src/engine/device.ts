// The browser's clock and vibration, behind the game's ports (frontend standard, section 4).

import type { Clock, Haptics } from '../game/ports';

/** The buzz on arrival, ms. */
const ARRIVAL_BUZZ_MS = 30;

export const browserHaptics: Haptics = {
  arrive: () => {
    // Absent on desktops and in Safari; there the arrival is silent.
    if ('vibrate' in navigator) navigator.vibrate(ARRIVAL_BUZZ_MS);
  },
};

export const browserClock: Clock = {
  now: () => Date.now(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};
