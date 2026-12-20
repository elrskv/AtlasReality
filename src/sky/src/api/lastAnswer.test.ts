import { describe, expect, it } from 'vitest';
import type { LastAnswer } from '../game/reveal/lastAnswer';
import type { AnsweredQuestion } from '../game/core/model';
import { sessionLastAnswer } from './lastAnswer';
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

const answer: AnsweredQuestion = {
  id: 2 ** 40,
  question: 'Что такое свет?',
  answer: 'Свет — это волна.',
  verification: 'ai_created',
  route: [
    { knowledge: 1, name: 'Свет', why: 'начало' },
    { knowledge: 2, name: 'Волна', why: 'природа' },
  ],
  next: ['а', 'б', 'в'],
  askedAt: 1_000,
};
const kept: LastAnswer = { questionId: 7, revealed: false };
const dry: LastAnswer = { questionId: 2 ** 40, revealed: true, answer };

describe('sessionLastAnswer', () => {
  it('keeps the record until it is cleared', () => {
    const store = sessionLastAnswer(memory());
    expect(store.load()).toBeNull();
    store.save(kept);
    expect(store.load()).toEqual(kept);
    store.save({ questionId: 7, revealed: true });
    expect(store.load()).toEqual({ questionId: 7, revealed: true });
    store.clear();
    expect(store.load()).toBeNull();
  });

  it('keeps the whole answer on the dry page, under a key of its own', () => {
    const storage = memory();
    const real = sessionLastAnswer(storage);
    const trial = sessionLastAnswer(storage, true);
    trial.save(dry);
    expect(trial.load()).toEqual(dry);
    expect(real.load()).toBeNull();
    real.save(kept);
    expect([...storage.items.keys()].sort()).toEqual(['atlas.last-answer.v1', 'atlas.last-answer.v1.dry']);
    trial.clear();
    expect(real.load()).toEqual(kept);
    expect(trial.load()).toBeNull();
  });

  it('reads the laid mark, an old record without it, and refuses a laid that is not a boolean', () => {
    const storage = memory();
    const store = sessionLastAnswer(storage);
    store.save({ questionId: 7, revealed: false, laid: true });
    expect(store.load()).toEqual({ questionId: 7, revealed: false, laid: true });
    storage.items.set('atlas.last-answer.v1', JSON.stringify({ questionId: 7, revealed: false }));
    expect(store.load()).toEqual({ questionId: 7, revealed: false });
    storage.items.set('atlas.last-answer.v1', JSON.stringify({ questionId: 7, revealed: false, laid: 1 }));
    expect(store.load()).toBeNull();
  });

  it('reads an answer with no next questions', () => {
    const store = sessionLastAnswer(memory(), true);
    const old: LastAnswer = { ...dry, answer: { ...answer, next: [] } };
    store.save(old);
    expect(store.load()).toEqual(old);
  });

  it('reads no answer on the real page and needs one on the dry page', () => {
    const storage = memory();
    storage.items.set('atlas.last-answer.v1', JSON.stringify(dry));
    storage.items.set('atlas.last-answer.v1.dry', JSON.stringify(kept));
    expect(sessionLastAnswer(storage).load()).toBeNull();
    expect(sessionLastAnswer(storage, true).load()).toBeNull();
  });

  it('drops the old record when a new one does not fit', () => {
    const storage = memory();
    const store = sessionLastAnswer(storage, true);
    store.save(dry);
    const full: SessionStorageLike = {
      getItem: storage.getItem,
      setItem: () => {
        throw new Error('full');
      },
      removeItem: storage.removeItem,
    };
    sessionLastAnswer(full, true).save({ ...dry, questionId: 9 });
    expect(store.load()).toBeNull();
  });

  it('does not read what is not a record of the last answer', () => {
    const storage = memory();
    const store = sessionLastAnswer(storage, true);
    const put = (text: string): void => {
      storage.items.set('atlas.last-answer.v1.dry', text);
    };
    const withAnswer = (change: object): string =>
      JSON.stringify({ questionId: 7, revealed: true, answer: { ...answer, ...change } });
    for (const bad of [
      'nope',
      '[]',
      'null',
      '3',
      '{}',
      JSON.stringify({ questionId: 0, revealed: true }),
      JSON.stringify({ questionId: 1.5, revealed: true }),
      JSON.stringify({ questionId: '7', revealed: true }),
      JSON.stringify({ questionId: 7 }),
      JSON.stringify({ questionId: 7, revealed: 'yes' }),
      JSON.stringify({ questionId: 7, revealed: true, answer: 'text' }),
      withAnswer({ id: 'x' }),
      withAnswer({ verification: 'sure' }),
      withAnswer({ route: [{ knowledge: 1, name: 'a' }] }),
      withAnswer({ route: 'none' }),
      withAnswer({ next: ['a', 'b'] }),
      withAnswer({ next: ['a', 'b', 3] }),
      withAnswer({ askedAt: 'today' }),
    ]) {
      put(bad);
      expect(store.load()).toBeNull();
    }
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
    const store = sessionLastAnswer(broken);
    expect(store.load()).toBeNull();
    expect(() => {
      store.save(kept);
      store.clear();
    }).not.toThrow();
  });
});
