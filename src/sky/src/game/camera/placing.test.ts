// A star placed from a way has a stand-in generality; one placed from a loaded knowledge has its own (§143).

import { describe, expect, it } from 'vitest';
import type { KnowledgeBasics } from '../core/model';
import { placedNear, putWays } from './placing';
import { StarStore, type Star } from '../sky/stars';

const basics = (id: number, generality: number): KnowledgeBasics => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality,
});

const guessedStar = (id: number): Star => ({
  ...basics(id, 0),
  position: [0, 0, 0],
  visited: false,
  guessed: true,
});

describe('placing and the stand-in generality', () => {
  it('a star placed beside from its name only is guessed', () => {
    const placed = placedNear([0, 0, 0], { id: 7, name: 'seven', kind: null }, new StarStore());
    expect(placed?.guessed).toBe(true);
  });

  it('a star placed beside from a loaded knowledge has its generality and is not guessed', () => {
    const placed = placedNear([0, 0, 0], basics(7, 40), new StarStore());
    expect(placed?.generality).toBe(40);
    expect(placed?.guessed).toBeUndefined();
  });

  it('the star whose ways are put, a guessed way star before, becomes loaded', () => {
    const store = new StarStore();
    store.put('ways', { stars: [guessedStar(3)], threads: [] });
    putWays(store, 'at', basics(3, 25), []);
    expect(store.get(3)?.generality).toBe(25);
    expect(store.get(3)?.guessed).toBeUndefined();
  });
});
