// The show on the sky's one turn of ways, shared with the card (review of T22): no callback of either is lost.

import { describe, expect, it } from 'vitest';
import { bench, waysTo } from './linksShowTesting';
import { SHOW_BATCH } from './linksShow';
import { knowledgeView } from '../core/testing';
import { sameWays } from '../sky/ways';

const newWays = () => knowledgeView(1, waysTo(6, 3));

describe('LinksShow and the card on one turn', () => {
  it('a flight during the fade of the end finishes the show by itself', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.show.end('escape');
    t.frame(0.1);
    expect(t.show.returning.value).toBe(true);
    t.standingAt.value = 5;
    t.frame(0.1);
    expect(t.show.at.value).toBeNull();
    expect(t.show.returning.value).toBe(false);
    expect(t.show.busy()).toBe(false);
    expect(t.show.active).toBe(false);
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(false);
  });

  it('a card changing the ways during the fade of the show begin is not lost', () => {
    const t = bench();
    t.show.begin(2);
    t.book.set(newWays());
    t.settle();
    expect(t.show.at.value).toBe(2);
    expect(sameWays(t.drawn.value?.ways ?? [], newWays().ways)).toBe(true);
  });

  it('a show begun during the fade of the card is postponed, and neither is lost', () => {
    const t = bench();
    t.book.set(newWays());
    expect(t.turn.fading).toBe(true);
    expect(t.show.begin(2)).toBe(true);
    t.settle();
    expect(t.show.at.value).toBe(2);
    expect(sameWays(t.drawn.value?.ways ?? [], newWays().ways)).toBe(true);
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(true);
  });

  it('an answer during the show leaves the card its pending refresh', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.book.set(newWays());
    t.revealing.value = true;
    expect(t.show.at.value).toBeNull();
    t.settle();
    expect(sameWays(t.drawn.value?.ways ?? [], newWays().ways)).toBe(true);
  });

  it('an end during the fade of the card waits for it and then runs', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.book.set(newWays());
    t.show.end('escape');
    t.settle();
    expect(t.show.at.value).toBeNull();
    expect(t.show.returning.value).toBe(false);
    expect(sameWays(t.drawn.value?.ways ?? [], newWays().ways)).toBe(true);
  });
});
