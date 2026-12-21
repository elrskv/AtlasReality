// The browser's storage for the card's writings, behind the game's ports: the notes of the presses in
// `localStorage` and the number of this tab in `sessionStorage`. Where the browser gives none (a private tab, a
// blocked page) the page keeps none.

import type { TabId, WritingNotes } from '../game/core/ports';
import { localCardNotes } from './cardNotes';
import { sessionTabId } from './tabId';

/** The notes of the writings, in `localStorage`; `now` is the clock's time, ms. */
export function browserNotes(now: () => number): WritingNotes {
  try {
    return localCardNotes(window.localStorage, now);
  } catch {
    return {
      load: () => [],
      save: () => undefined,
      update: () => undefined,
      remove: () => undefined,
      settle: () => undefined,
    };
  }
}

/** The number of this tab, in `sessionStorage`; where the browser gives none it lives as long as the page. */
export function browserTab(): TabId {
  try {
    return sessionTabId(window.sessionStorage);
  } catch {
    return sessionTabId(null);
  }
}
