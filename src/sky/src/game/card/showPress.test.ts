// The press that begins a links show from a message, an outcome or a window (clarifications 23, 24).

import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { bench, waysTo } from './linksShowTesting';
import { ShowPress } from './showPress';
import { knowledgeView } from '../core/testing';
import type { KnowledgeId } from '../core/model';

function pressBench() {
  const t = bench();
  const field = signal(false);
  const answer = signal(false);
  const opened: KnowledgeId[] = [];
  const press = new ShowPress({
    windows: [
      { open: () => t.card.peek() !== null, close: () => (t.card.value = null) },
      { open: () => field.peek(), close: () => (field.value = false) },
      { open: () => answer.peek(), close: () => (answer.value = false) },
    ],
    begin: (id) => t.show.begin(id),
    onSky: (id) => t.store.get(id) !== undefined,
    hasWays: (id) => (t.book.view(id)?.ways.length ?? 0) > 0,
    answering: () => t.ready.peek() || t.revealing.peek(),
    open: (id) => opened.push(id),
  });
  return { ...t, field, answer, opened, press };
}

describe('ShowPress', () => {
  it.each([
    ['the card window', 'card'],
    ['the question field', 'field'],
    ['the answer window', 'answer'],
  ] as const)('24: «Показать» with %s open shuts it, then the show begins', (_, which) => {
    const t = pressBench();
    if (which === 'card') t.card.value = 2;
    if (which === 'field') t.field.value = true;
    if (which === 'answer') t.answer.value = true;
    t.press.press(2);
    expect(t.card.value).toBeNull();
    expect(t.field.value).toBe(false);
    expect(t.answer.value).toBe(false);
    expect(t.show.active).toBe(true);
    t.settle();
    expect(t.show.at.value).toBe(2);
    expect(t.opened).toEqual([]);
  });

  it('a window that is shut is not touched', () => {
    const t = pressBench();
    let closed = 0;
    const press = new ShowPress({
      windows: [{ open: () => false, close: () => (closed += 1) }],
      begin: () => true,
      onSky: () => true,
      hasWays: () => true,
      answering: () => false,
      open: () => undefined,
    });
    expect(press.show(2)).toBe(true);
    expect(closed).toBe(0);
    expect(t.opened).toEqual([]);
  });

  it('the author paged away while the links were sought: «Показать» opens the window of the star', () => {
    const t = pressBench();
    // Star 12 stands among the ways of a page; its links are asked for, then the author pages on.
    t.store.put('ways', {
      stars: [{ ...knowledgeView(12, []).star, position: [5, 5, 5], visited: false }],
      threads: [],
    });
    expect(t.store.get(12)).toBeDefined();
    t.store.remove('ways');
    t.book.set(knowledgeView(12, waysTo(4, 2)));
    expect(t.press.show(12)).toBe(false);
    t.press.press(12);
    expect(t.show.active).toBe(false);
    expect(t.opened).toEqual([12]);
  });

  it('24: a star with no ways left: nothing, the message just goes', () => {
    const t = pressBench();
    t.press.press(3);
    expect(t.show.active).toBe(false);
    expect(t.opened).toEqual([]);
  });

  it('24: a star gone from the sky whose ways are gone too: nothing, the message just goes', () => {
    const t = pressBench();
    t.book.set(knowledgeView(12, []));
    t.press.press(12);
    expect(t.show.active).toBe(false);
    expect(t.opened).toEqual([]);
  });

  it('23: an answer held for its transfer comes first: no show and no window', () => {
    const t = pressBench();
    t.ready.value = true;
    t.book.set(knowledgeView(12, waysTo(4, 2)));
    t.press.press(12);
    expect(t.show.active).toBe(false);
    expect(t.opened).toEqual([]);
  });
});
