// The number of this browser tab (spec F002 1.2.1, clarification 22; plan «Данные»): a random string in
// `sessionStorage`, made at the first ask. It outlives a reload of the same tab; a copy of a tab gets the same
// number, another tab its own. Without a storage the number lives as long as the page.

import type { TabId } from '../game/core/ports';

const KEY = 'atlas.tab.v1';

/** The part of `Storage` that is used, so that tests need no browser. */
export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const randomMark = (): string => Math.random().toString(36).slice(2, 12).padEnd(6, '0');

export function sessionTabId(storage: SessionStorageLike | null, random = randomMark): TabId {
  let held: string | null = null;
  return {
    get: () => {
      if (held !== null) return held;
      try {
        held = storage?.getItem(KEY) ?? null;
      } catch {
        held = null;
      }
      if (held !== null) return held;
      const made = random();
      held = made;
      try {
        storage?.setItem(KEY, made);
      } catch {
        // Not kept: a reload makes a new number and a writing pressed before it reads as another tab's.
      }
      return made;
    },
  };
}
