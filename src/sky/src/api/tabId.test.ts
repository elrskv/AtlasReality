import { describe, expect, it } from 'vitest';
import { sessionTabId, type SessionStorageLike } from './tabId';

const memory = (): SessionStorageLike & { readonly items: Map<string, string> } => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
};

describe('sessionTabId', () => {
  it('makes the number on the first ask and keeps it in the tab for a reload', () => {
    const storage = memory();
    let made = 0;
    const random = () => `r${String(++made)}`;
    const tab = sessionTabId(storage, random);
    expect(storage.items.size).toBe(0);
    expect(tab.get()).toBe('r1');
    expect(tab.get()).toBe('r1');
    expect(storage.items.get('atlas.tab.v1')).toBe('r1');
    // The page reloaded in the same tab (or a copy of the tab): the same number.
    expect(sessionTabId(storage, random).get()).toBe('r1');
    // Another tab has its own storage, and so its own number.
    expect(sessionTabId(memory(), random).get()).toBe('r2');
  });

  it('keeps the number for the life of the page when the storage fails', () => {
    const broken: SessionStorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const tab = sessionTabId(broken, () => 'r');
    expect(tab.get()).toBe('r');
    expect(tab.get()).toBe('r');
    expect(sessionTabId(null, () => 's').get()).toBe('s');
  });

  it('makes a random number by default', () => {
    const one = sessionTabId(memory()).get();
    expect(one).toMatch(/^[a-z0-9]{6,}$/u);
    expect(sessionTabId(memory()).get()).not.toBe(one);
  });
});
