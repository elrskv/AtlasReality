import { describe, expect, it } from 'vitest';
import { sessionPending, type SessionStorageLike } from './pending';

const memory = (): SessionStorageLike & { readonly items: Map<string, string> } => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
};

describe('sessionPending', () => {
  it('keeps the question until it is cleared', () => {
    const store = sessionPending(memory());
    expect(store.load()).toBeNull();
    store.save({ kind: 'own', text: 'Что такое свет?', since: 123 });
    expect(store.load()).toEqual({ kind: 'own', text: 'Что такое свет?', since: 123 });
    store.save({ kind: 'next', text: 'a  b', since: null });
    expect(store.load()).toEqual({ kind: 'next', text: 'a  b', since: null });
    store.clear();
    expect(store.load()).toBeNull();
  });

  it('ignores a note that is not a pending question', () => {
    const storage = memory();
    const store = sessionPending(storage);
    for (const bad of [
      'nope',
      '[]',
      'null',
      '{"kind":"own"}',
      '{"kind":"x","text":"a","since":1}',
      '{"kind":"own","text":"a","since":"1"}',
    ]) {
      storage.setItem('atlas.pending-question', bad);
      expect(store.load()).toBeNull();
    }
  });

  it('survives a storage that refuses', () => {
    const refusing: SessionStorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const store = sessionPending(refusing);
    store.save({ kind: 'own', text: 'a', since: null });
    store.clear();
    expect(store.load()).toBeNull();
  });
});
