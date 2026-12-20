// Review of T22 by the blind check: the star whose card is open outlives the show, and what is drawn follows
// what the book holds even when the geometry of the ways does not change.

import { describe, expect, it } from 'vitest';
import { bench, waysTo } from './linksShowTesting';
import { cardOf, knowledgeView, way } from '../core/testing';
import type { Way } from '../core/model';

describe('the neighbour whose card is open', () => {
  it('a neighbour only the show placed stays on the sky while its card is open, and can be shown', () => {
    const t = bench();
    t.book.set(knowledgeView(2, waysTo(20, 2)));
    t.book.set(knowledgeView(20, waysTo(5, 2)));
    t.show.begin(2);
    t.settle();
    expect(t.store.get(20)).toBeDefined();
    t.card.value = 20;
    t.settle();
    expect(t.show.at.value).toBeNull();
    expect(t.store.get(20)).toBeDefined();
    // «Связи» in that card: the window closes, then the show begins.
    t.card.value = null;
    expect(t.show.begin(20)).toBe(true);
    t.settle();
    expect(t.show.at.value).toBe(20);
    expect(t.store.get(21)).toBeUndefined();
  });
});

describe('«Связи» in the card of a neighbour before the fade of the end is over', () => {
  it('the new show keeps its origin and its threads: the fade of the old end does not clear them', () => {
    const t = bench();
    t.book.set(knowledgeView(2, waysTo(20, 2)));
    t.book.set(knowledgeView(20, waysTo(5, 2)));
    t.show.begin(2);
    t.settle();
    t.card.value = 20;
    t.frame(0.1);
    expect(t.show.returning.value).toBe(true);
    t.card.value = null;
    expect(t.show.begin(20)).toBe(true);
    t.settle();
    expect(t.show.at.value).toBe(20);
    expect(t.store.get(20)).toBeDefined();
    expect(t.store.threads().filter((x) => x.from === 20)).toHaveLength(2);
    expect(t.store.shows('links-show', 5)).toBe(true);
  });
});

describe('a turn that is not ours', () => {
  it('a show begun while another began the turn in place of our pending end waits for it, and drops nothing', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.show.end('escape');
    let foreign = 0;
    // The card cancelled the turn and began its own before the show looked.
    t.turn.begin(() => {
      foreign += 1;
    });
    expect(t.show.begin(1)).toBe(true);
    t.settle();
    expect(foreign).toBe(1);
    expect(t.show.at.value).toBe(1);
  });
});

describe('what is drawn follows the book', () => {
  const confirmedOnly = (ways: readonly Way[]): Way[] => ways.map((w) => ({ ...w, confirmed: false }));

  it('a change of «✓» alone updates the view with no new fade', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    const before = t.show.view.value;
    t.book.set(knowledgeView(2, confirmedOnly(before?.ways ?? [])));
    expect(t.turn.turning).toBe(false);
    expect(t.show.view.value?.ways.every((w) => !w.confirmed)).toBe(true);
    expect(t.show.at.value).toBe(2);
  });

  it('a card taking the place of proposed links with the same targets updates the view with no new fade', () => {
    const t = bench();
    const proposed = [way(5, 'cause'), way(6, 'cause')].map((w) => ({ ...w, claim: 'because' }));
    t.book.set(knowledgeView(2, proposed));
    t.show.begin(2);
    t.settle();
    expect(t.show.view.value?.card).toBeNull();
    t.book.set(knowledgeView(2, [], cardOf(proposed)));
    expect(t.turn.turning).toBe(false);
    expect(t.show.view.value?.card).not.toBeNull();
  });
});
