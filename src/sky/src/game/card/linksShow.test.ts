// The links show (spec F002 1.2, criterion 13a-c, 13h; plan decisions 3 and 4).

import { describe, expect, it } from 'vitest';
import { bench, waysTo } from './linksShowTesting';
import { SHOW_BATCH } from './linksShow';
import { knowledgeView } from '../core/testing';
import { WAYS_FADE_SECONDS } from '../sky/waysTurn';

describe('LinksShow begin', () => {
  it('13a: turns the ways, then puts all the ways of the star around it in one batch', () => {
    const t = bench();
    expect(t.show.begin(1)).toBe(true);
    // The old ways fade first: the show is not on yet.
    expect(t.show.at.value).toBeNull();
    expect(t.camera.log).toEqual(['remember', 'star']);
    t.turn.advance(WAYS_FADE_SECONDS);
    expect(t.show.at.value).toBe(1);
    for (const to of [4, 5, 6, 7, 8]) expect(t.store.shows(SHOW_BATCH, to)).toBe(true);
    expect(t.store.threads().filter((x) => x.from === 1)).toHaveLength(5);
  });

  it('13b: a foreign star is shown without the journey standing there', () => {
    const t = bench();
    t.show.begin(2);
    t.turn.advance(WAYS_FADE_SECONDS);
    expect(t.show.at.value).toBe(2);
    expect(t.standingAt.value).toBe(1);
    expect(t.camera.position).toEqual([20, 0, 0]);
    t.show.end('escape');
    t.settle();
    expect(t.camera.position).toEqual([0, 0, 0]);
    expect(t.standingAt.value).toBe(1);
  });

  it('shows nothing for a knowledge without ways, or one the sky does not show', () => {
    const t = bench();
    expect(t.show.begin(3)).toBe(false);
    expect(t.show.begin(99)).toBe(false);
    expect(t.camera.log).toEqual([]);
    expect(t.show.at.value).toBeNull();
  });

  it('a new show replaces the one going; the view is remembered from the first', () => {
    const t = bench();
    t.show.begin(1);
    t.settle();
    t.show.begin(2);
    t.settle();
    expect(t.show.at.value).toBe(2);
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(true);
    expect(t.store.shows(SHOW_BATCH, 8)).toBe(false);
    expect(t.camera.log.filter((x) => x === 'remember')).toHaveLength(1);
    t.show.end('escape');
    t.settle();
    expect(t.camera.position).toEqual([0, 0, 0]);
  });
});

describe('LinksShow end', () => {
  it('13a: fades back, removes the batch and puts the camera back', () => {
    const t = bench();
    t.show.begin(1);
    t.settle();
    t.show.end('escape');
    expect(t.show.returning.value).toBe(true);
    expect(t.camera.log.at(-1)).toBe('restore');
    expect(t.show.at.value).toBe(1);
    t.turn.advance(WAYS_FADE_SECONDS);
    expect(t.show.at.value).toBeNull();
    expect(t.show.returning.value).toBe(false);
    expect(t.store.shows(SHOW_BATCH, 4)).toBe(false);
  });

  it('13c: an end with no show does nothing', () => {
    const t = bench();
    t.show.end('escape');
    expect(t.camera.log).toEqual([]);
    expect(t.turn.turning).toBe(false);
  });

  it('a flight to a neighbour ends it at once and leaves the camera to the flight', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.standingAt.value = 5;
    expect(t.show.at.value).toBeNull();
    expect(t.camera.log).not.toContain('restore');
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(false);
  });

  it('any window opening ends it, gently', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.card.value = 2;
    expect(t.show.returning.value).toBe(true);
    t.turn.advance(WAYS_FADE_SECONDS);
    expect(t.show.at.value).toBeNull();
  });

  it('the book taking the ways away ends it; other ways are drawn anew', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.book.set(knowledgeView(2, waysTo(6, 3)));
    t.settle();
    expect(t.store.shows(SHOW_BATCH, 8)).toBe(true);
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(false);
    t.book.set(knowledgeView(2, []));
    expect(t.show.returning.value).toBe(true);
    t.turn.advance(WAYS_FADE_SECONDS);
    expect(t.show.at.value).toBeNull();
  });
});

describe('LinksShow and the answer', () => {
  it('13h: an answer waiting for the transfer allows no show', () => {
    const t = bench();
    t.ready.value = true;
    expect(t.show.begin(2)).toBe(false);
    expect(t.camera.log).toEqual([]);
    expect(t.show.at.value).toBeNull();
    expect(t.turn.turning).toBe(false);
  });

  it('13h: an answer coming during the show ends it at once, the view back before the gathering', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.revealing.value = true;
    expect(t.show.at.value).toBeNull();
    expect(t.camera.log.at(-1)).toBe('restore');
    expect(t.camera.position).toEqual([0, 0, 0]);
    expect(t.store.shows(SHOW_BATCH, 5)).toBe(false);
    expect(t.turn.turning).toBe(false);
    expect(t.show.returning.value).toBe(false);
  });

  it('13h: an answer held for the transfer ends a show the same way', () => {
    const t = bench();
    t.show.begin(1);
    t.settle();
    t.ready.value = true;
    expect(t.show.at.value).toBeNull();
    expect(t.camera.log.at(-1)).toBe('restore');
  });

  it('13h: an answer coming before the ways turned ends the show that was starting', () => {
    const t = bench();
    t.show.begin(2);
    t.revealing.value = true;
    t.turn.advance(1);
    expect(t.show.at.value).toBeNull();
    expect(t.camera.position).toEqual([0, 0, 0]);
  });
});
