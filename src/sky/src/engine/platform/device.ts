// The browser's clock and vibration, behind the game's ports (frontend standard, section 4).

import type { Clock, Entropy, Haptics } from '../../game/core/ports';

/** The buzz on arrival, ms. */
const ARRIVAL_BUZZ_MS = 30;

export const browserHaptics: Haptics = {
  arrive: () => {
    // Absent on desktops and in Safari; there the arrival is silent.
    if ('vibrate' in navigator) navigator.vibrate(ARRIVAL_BUZZ_MS);
  },
};

/** Random bytes of the browser. `getRandomValues` works on a page over plain http; `randomUUID` does not. */
export const browserEntropy: Entropy = {
  bytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
};

export const browserClock: Clock = {
  now: () => Date.now(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};
