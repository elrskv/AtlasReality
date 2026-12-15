import { describe, expect, it } from 'vitest';
import { sessionRouteChoice } from './routeChoice';
import type { SessionStorageLike } from './pending';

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

describe('sessionRouteChoice', () => {
  it('keeps the route until it is cleared', () => {
    const store = sessionRouteChoice(memory());
    expect(store.load()).toBeNull();
    store.save({ questionId: 7, step: 2 });
    expect(store.load()).toEqual({ questionId: 7, step: 2 });
    store.save({ questionId: 8, step: 0 });
    expect(store.load()).toEqual({ questionId: 8, step: 0 });
    store.clear();
    expect(store.load()).toBeNull();
  });

  it('keeps the dry page apart under a key of its own', () => {
    const storage = memory();
    const real = sessionRouteChoice(storage);
    const trial = sessionRouteChoice(storage, true);
    trial.save({ questionId: 3, step: 1 });
    expect(real.load()).toBeNull();
    real.save({ questionId: 4, step: 0 });
    expect([...storage.items.keys()].sort()).toEqual(['atlas.route.v1', 'atlas.route.v1.dry']);
    trial.clear();
    expect(real.load()).toEqual({ questionId: 4, step: 0 });
    expect(trial.load()).toBeNull();
  });

  it('does not read what is not a remembered route', () => {
    const storage = memory();
    const store = sessionRouteChoice(storage);
    for (const bad of [
      'nope',
      '[]',
      'null',
      '3',
      '{}',
      JSON.stringify({ questionId: 0, step: 0 }),
      JSON.stringify({ questionId: 1.5, step: 0 }),
      JSON.stringify({ questionId: '7', step: 0 }),
      JSON.stringify({ questionId: 7 }),
      JSON.stringify({ questionId: 7, step: -1 }),
      JSON.stringify({ questionId: 7, step: 0.5 }),
      JSON.stringify({ questionId: 7, step: '1' }),
    ]) {
      storage.items.set('atlas.route.v1', bad);
      expect(store.load()).toBeNull();
    }
  });

  it('drops the old record when a new one does not fit', () => {
    const storage = memory();
    sessionRouteChoice(storage).save({ questionId: 7, step: 1 });
    const full: SessionStorageLike = {
      getItem: storage.getItem,
      setItem: () => {
        throw new Error('full');
      },
      removeItem: storage.removeItem,
    };
    sessionRouteChoice(full).save({ questionId: 9, step: 0 });
    expect(sessionRouteChoice(storage).load()).toBeNull();
  });

  it('survives a storage that throws', () => {
    const broken: SessionStorageLike = {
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
    const store = sessionRouteChoice(broken);
    expect(store.load()).toBeNull();
    expect(() => {
      store.save({ questionId: 7, step: 0 });
      store.clear();
    }).not.toThrow();
  });
});
