import { describe, expect, it } from 'vitest';
import type { CardLink } from './model';
import { fail, ok } from './result';
import { cardOf, knowledgeView, stubApi, way } from './testing';
import { AreaMemory, nextOnRoute, waysShown } from './ways';

const view = knowledgeView(1, [way(2), way(3), way(4), way(5), way(6), way(7), way(8)]);

describe('waysShown', () => {
  it('shows three at a time, counting what is left, and starts over', () => {
    expect(waysShown(view, 'explorer', 0)).toEqual({
      ways: view.ways.slice(0, 3),
      remaining: 4,
      canPage: true,
    });
    expect(waysShown(view, 'explorer', 1).remaining).toBe(1);
    expect(waysShown(view, 'explorer', 2)).toEqual({ ways: view.ways.slice(6), remaining: 0, canPage: true });
    expect(waysShown(view, 'explorer', 3).ways).toEqual(view.ways.slice(0, 3));
  });

  it('has nothing to page through with three ways or fewer', () => {
    expect(waysShown(knowledgeView(1, [way(2)]), 'explorer', 0).canPage).toBe(false);
    expect(waysShown(knowledgeView(1), 'explorer', 5)).toEqual({ ways: [], remaining: 0, canPage: false });
  });

  it('shows every link of the card in the atlas mode', () => {
    const links = [way(9, 'cause'), way(10, 'history'), way(11, 'structure'), way(12, 'application')];
    const carded = knowledgeView(1, view.ways, cardOf(links));
    expect(waysShown(carded, 'atlas', 0)).toEqual({ ways: links, remaining: 0, canPage: false });
  });

  it('leaves out a link without a target: it is no way, in either mode', () => {
    const invented: CardLink = { ...way(0, 'cause'), to: null };
    const carded = knowledgeView(1, view.ways, cardOf([way(9, 'cause'), invented, way(10, 'history')]));
    expect(waysShown(carded, 'explorer', 0).ways).toEqual([way(9, 'cause'), way(10, 'history')]);
    expect(waysShown(carded, 'atlas', 0).ways).toEqual([way(9, 'cause'), way(10, 'history')]);
  });

  it('keeps the ways a trial card had when none of its links has a target', () => {
    const invented: CardLink = { ...way(0, 'cause'), to: null };
    const card = cardOf([invented]);
    const trial = { ...knowledgeView(1, view.ways, card), trial: 'card' as const };
    expect(waysShown(trial, 'explorer', 0).ways).toEqual(view.ways.slice(0, 3));
    expect(waysShown(trial, 'atlas', 0).ways).toEqual(view.ways);
    // A saved card whose links were all taken off shows no ways: on purpose.
    expect(waysShown(knowledgeView(1, view.ways, card), 'explorer', 0).ways).toEqual([]);
  });

  it('pages the links of the card, not the first ways, when the star has a card (article 11)', () => {
    const links = [way(9, 'cause'), way(10, 'history'), way(11, 'structure'), way(12, 'application')];
    const carded = knowledgeView(1, view.ways, cardOf(links));
    expect(waysShown(carded, 'explorer', 0)).toEqual({
      ways: links.slice(0, 3),
      remaining: 1,
      canPage: true,
    });
    expect(waysShown(carded, 'explorer', 1).ways).toEqual(links.slice(3));
  });

  it('falls back to the explorer without a card', () => {
    expect(waysShown(view, 'atlas', 0).ways).toHaveLength(3);
  });
});

describe('nextOnRoute', () => {
  const routes = [
    { questionId: 1, question: 'a', steps: [1, 2, 3] },
    { questionId: 2, question: 'b', steps: [5, 2, 6] },
  ];

  it('follows the route the author came along', () => {
    expect(nextOnRoute(routes, 2, 1)).toBe(3);
    expect(nextOnRoute(routes, 2, 5)).toBe(6);
  });

  it('takes the latest route when the author came from elsewhere', () => {
    expect(nextOnRoute(routes, 2, null)).toBe(6);
    expect(nextOnRoute(routes, 2, 99)).toBe(6);
  });

  it('ends with the route the author came along, even where another route goes on', () => {
    const shared = [
      { questionId: 1, question: 'a', steps: [1, 2] },
      { questionId: 2, question: 'b', steps: [3, 2, 4] },
    ];
    expect(nextOnRoute(shared, 2, 1)).toBeNull();
    expect(nextOnRoute(shared, 2, 3)).toBe(4);
  });

  it('has no next step at the end of a route or off routes', () => {
    expect(nextOnRoute(routes, 3, 2)).toBeNull();
    expect(nextOnRoute(routes, 42, null)).toBeNull();
  });
});

describe('AreaMemory', () => {
  it('asks once per knowledge', async () => {
    let asked = 0;
    const memory = new AreaMemory(
      stubApi({
        knowledge: (id) => {
          asked += 1;
          return Promise.resolve(ok({ ...knowledgeView(id), largeAreas: ['physics', 'math'] as const }));
        },
      }),
    );
    expect(await memory.areaOf(4)).toBe('physics');
    expect(await memory.areaOf(4)).toBe('physics');
    expect(asked).toBe(1);
  });

  it('answers null for no area', async () => {
    const memory = new AreaMemory(stubApi({ knowledge: (id) => Promise.resolve(ok(knowledgeView(id))) }));
    expect(await memory.areaOf(4)).toBeNull();
  });

  it('asks again after a failure', async () => {
    let asked = 0;
    const memory = new AreaMemory(
      stubApi({
        knowledge: () => {
          asked += 1;
          return Promise.resolve(fail('offline', 'нет связи'));
        },
      }),
    );
    expect(await memory.areaOf(4)).toBeNull();
    expect(await memory.areaOf(4)).toBeNull();
    expect(asked).toBe(2);
  });
});
