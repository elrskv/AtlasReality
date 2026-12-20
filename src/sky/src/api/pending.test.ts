import { describe, expect, it } from 'vitest';
import type { PendingQuestion } from '../game/answer/pending';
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

const own: PendingQuestion = {
  number: '3f2c1a9e-5b7d-4c11-8a02-6d9e0b1c2d3e',
  sent: { kind: 'own', text: 'Что такое свет?' },
  sentAt: 123,
};
const next: PendingQuestion = {
  number: 'b',
  sent: { kind: 'next', from: 7, n: 2 },
  sentAt: 456,
};

describe('sessionPending, the mark of a send that ended in 5xx', () => {
  it('keeps the mark through a save and a load', () => {
    const store = sessionPending(memory());
    store.save({ ...own, failed: true });
    expect(store.load()).toEqual({ ...own, failed: true });
  });

  it('reads no mark from a note that has anything but true there', () => {
    const items = memory();
    items.setItem('atlas.pending-question.v2', JSON.stringify({ ...own, failed: 'yes' }));
    expect(sessionPending(items).load()).toEqual(own);
  });
});

describe('sessionPending', () => {
  it('keeps the send with its number until it is cleared', () => {
    const store = sessionPending(memory());
    expect(store.load()).toBeNull();
    store.save(own);
    expect(store.load()).toEqual(own);
    store.save(next);
    expect(store.load()).toEqual(next);
    store.clear();
    expect(store.load()).toBeNull();
  });

  it('ignores a note that is not a pending send, the old kind of note included', () => {
    const storage = memory();
    const store = sessionPending(storage);
    store.save(own);
    const [key] = [...storage.items.keys()];
    for (const bad of [
      'nope',
      '[]',
      'null',
      '{"kind":"own","text":"a","since":1}',
      '{"number":"a","sent":{"kind":"own"},"sentAt":1}',
      '{"number":"","sent":{"kind":"own","text":"a"},"sentAt":1}',
      '{"number":"a","sent":{"kind":"next","from":0,"n":1},"sentAt":1}',
      '{"number":"a","sent":{"kind":"next","from":1.5,"n":1},"sentAt":1}',
      '{"number":"a","sent":{"kind":"next","from":1,"n":4},"sentAt":1}',
      '{"number":"a","sent":{"kind":"x"},"sentAt":1}',
      '{"number":"a","sent":{"kind":"own","text":"a"},"sentAt":"1"}',
      '{"number":"a","sent":{"kind":"own","text":"a"}}',
    ]) {
      storage.setItem(key ?? '', bad);
      expect(store.load(), bad).toBeNull();
    }
  });

  it('reads a note an older page kept under the key of its mode to be sought only, never sent again', () => {
    const storage = memory();
    storage.setItem('atlas.pending-question', JSON.stringify(own));
    // A next question of an older page kept its text, and one older still did not: both are read.
    storage.setItem(
      'atlas.pending-question.dry',
      JSON.stringify({ ...next, sent: { ...next.sent, text: 't' } }),
    );
    expect(sessionPending(storage).load()).toEqual({ ...own, seekOnly: true });
    expect(sessionPending(storage, true).load()).toEqual({ ...next, seekOnly: true });
    // A note of this page goes first; clearing it clears the older one too.
    const store = sessionPending(storage);
    store.save(next);
    expect(store.load()).toEqual(next);
    store.clear();
    expect(store.load()).toBeNull();
    expect(storage.items.has('atlas.pending-question')).toBe(false);
  });

  it('keeps a dry page apart: the same tab without ?dry does not see its send, nor the other way round', () => {
    const storage = memory();
    sessionPending(storage, true).save(own);
    expect(sessionPending(storage).load()).toBeNull();
    expect(sessionPending(storage, true).load()).toEqual(own);
    sessionPending(storage).save(next);
    expect(sessionPending(storage, true).load()).toEqual(own);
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
    store.save(own);
    store.clear();
    expect(store.load()).toBeNull();
  });
});
