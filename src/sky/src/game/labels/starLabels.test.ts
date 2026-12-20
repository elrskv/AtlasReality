import { describe, expect, it } from 'vitest';
import type { ConstellationInfo, KnowledgeId, KnowledgeView } from '../core/model';
import { RouteChoice } from '../sky/routeChoice';
import type { Star } from '../sky/stars';
import {
  LABEL_CAPACITY,
  LABEL_RULES,
  LabelKind,
  labelCandidates,
  routeOf,
  type LabelInput,
} from './starLabels';
import { knowledgeView, way } from '../core/testing';

const star = (id: number): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: 1,
  position: [id, 0, 0],
  visited: false,
});

const route = (questionId: number, steps: number[]): ConstellationInfo => ({
  questionId,
  question: 'q',
  steps,
});

/** A sky of stars 1…`count`, the author at star 1 with ways to 10, 11, 12. */
function input(extra: Partial<LabelInput> = {}, count = 30): LabelInput {
  const stars = new Map<KnowledgeId, Star>();
  for (let id = 1; id <= count; id++) stars.set(id, star(id));
  return {
    level: 'star',
    standing: 1,
    standingName: 'the current one',
    cameFrom: null,
    hinted: null,
    constellations: [route(1, [1, 2, 3])],
    choice: new RouteChoice(),
    ways: [way(10), way(11), way(12)],
    stars: { get: (id) => stars.get(id) },
    ...extra,
  };
}

const kinds = (set: ReturnType<typeof labelCandidates>): [number, number][] => set.map((c) => [c.id, c.kind]);

describe('labelCandidates', () => {
  it('names the current star, the route, then the ways, in that order', () => {
    expect(kinds(labelCandidates(input()))).toEqual([
      [1, LabelKind.Current],
      [2, LabelKind.Route],
      [3, LabelKind.Route],
      [10, LabelKind.Way],
      [11, LabelKind.Way],
      [12, LabelKind.Way],
    ]);
  });

  it('names the current star by what the service says, the rest by what the sky shows', () => {
    const set = labelCandidates(input());
    expect(set[0]?.name).toBe('the current one');
    expect(set[1]?.name).toBe('star 2');
  });

  it('points at the position of the star, not at a copy', () => {
    const view = input();
    const set = labelCandidates(view);
    expect(set[1]?.position).toBe(view.stars.get(2)?.position);
  });

  it('has nothing at the whole sky', () => {
    expect(labelCandidates(input({ level: 'sky' }))).toEqual([]);
  });

  it('has labels at the constellation too', () => {
    expect(labelCandidates(input({ level: 'constellation' })).length).toBeGreaterThan(0);
  });

  it('has nothing where the author stands nowhere', () => {
    expect(labelCandidates(input({ standing: null }))).toEqual([]);
  });

  it('puts the named star under the cursor second, and not twice', () => {
    const set = labelCandidates(input({ hinted: 11 }));
    expect(kinds(set).slice(0, 2)).toEqual([
      [1, LabelKind.Current],
      [11, LabelKind.Named],
    ]);
    expect(set.filter((c) => c.id === 11)).toHaveLength(1);
  });

  it('gives a route star under the cursor to the cursor', () => {
    const set = labelCandidates(input({ hinted: 3 }));
    expect(set.filter((c) => c.id === 3).map((c) => c.kind)).toEqual([LabelKind.Named]);
  });

  it('leaves the current star under the cursor to its own label', () => {
    const set = labelCandidates(input({ hinted: 1 }));
    expect(set.filter((c) => c.kind === LabelKind.Named)).toEqual([]);
    expect(set[0]?.kind).toBe(LabelKind.Current);
  });

  it('keeps a way that is also a route step once, as a route step', () => {
    const set = labelCandidates(input({ ways: [way(2), way(10)] }));
    expect(set.filter((c) => c.id === 2).map((c) => c.kind)).toEqual([LabelKind.Route]);
  });

  it('numbers the route stars by step', () => {
    const set = labelCandidates(input({ constellations: [route(1, [3, 1, 2, 4])] }));
    const steps = set.filter((c) => c.kind === LabelKind.Route);
    expect(steps.map((c) => c.id)).toEqual([3, 2, 4]);
    expect(steps.map((c) => c.order)).toEqual([0, 2, 3]);
  });

  it('skips a star the sky does not show', () => {
    const set = labelCandidates(input({ ways: [way(10), way(999)] }));
    expect(set.map((c) => c.id)).not.toContain(999);
  });

  it('has no route star for a star on no route', () => {
    const set = labelCandidates(input({ standing: 20, constellations: [route(1, [1, 2, 3])] }));
    expect(set.some((c) => c.kind === LabelKind.Route)).toBe(false);
  });

  it('holds no more than the capacity', () => {
    const ways = Array.from({ length: 200 }, (_, i) => way(i + 2));
    const set = labelCandidates(input({ ways, constellations: [] }, 300));
    expect(set).toHaveLength(LABEL_CAPACITY);
    expect(set[0]?.kind).toBe(LabelKind.Current);
  });
});

describe('the second line of a label (spec F002)', () => {
  const notes = (...pairs: [number, string][]): ReadonlyMap<number, string> => new Map(pairs);

  it('goes with the current star, a route star and a way, and the others have none', () => {
    const set = labelCandidates(input({ notes: notes([1, 'no ways'], [2, 'writing'], [10, 'writing']) }));
    expect(set.map((c) => [c.id, c.note])).toEqual([
      [1, 'no ways'],
      [2, 'writing'],
      [3, undefined],
      [10, 'writing'],
      [11, undefined],
      [12, undefined],
    ]);
  });

  it('names a star being written that nothing else names, last, after the ways', () => {
    const set = labelCandidates(input({ notes: notes([20, 'writing'], [21, 'writing']) }));
    expect(kinds(set).slice(-2)).toEqual([
      [20, LabelKind.Writing],
      [21, LabelKind.Writing],
    ]);
    expect(LabelKind.Writing).toBeGreaterThan(LabelKind.Way);
    expect(set.at(-1)?.note).toBe('writing');
    expect(set.at(-1)?.name).toBe('star 21');
  });

  it('does not name a star twice, and skips a star the sky does not show', () => {
    const set = labelCandidates(input({ notes: notes([10, 'writing'], [999, 'writing']) }));
    expect(set.filter((c) => c.id === 10)).toHaveLength(1);
    expect(set.some((c) => c.id === 999)).toBe(false);
  });

  it('names nothing at the whole sky: only the circle is left', () => {
    expect(labelCandidates(input({ level: 'sky', notes: notes([20, 'writing']) }))).toEqual([]);
  });

  it('leaves a set without notes as it was', () => {
    expect(labelCandidates(input()).every((c) => !('note' in c))).toBe(true);
  });
});

describe('the «✓» of a confirmed way (F002 1.2, clarification 24)', () => {
  const marks = (
    _view: KnowledgeView,
    w: { to: number | null },
  ): { aiMade: boolean; confirmed: boolean } => ({
    aiMade: true,
    confirmed: w.to === 10,
  });
  const waysOf = knowledgeView(1);

  it('marks the confirmed ways only, and no other kind of star', () => {
    const set = labelCandidates(input({ ways: [way(10), way(11)], hinted: 2, marks, waysOf }));
    expect(set.filter((c) => c.confirmed === true).map((c) => c.id)).toEqual([10]);
    expect(set.find((c) => c.id === 11)?.confirmed).toBeUndefined();
  });

  it('marks nothing without the function', () => {
    expect(labelCandidates(input({ ways: [way(10)] })).some((c) => c.confirmed !== undefined)).toBe(false);
  });

  it('keeps the «✓» of a route star that is also a confirmed way', () => {
    const set = labelCandidates(
      input({ ways: [way(2)], marks: () => ({ aiMade: true, confirmed: true }), waysOf }),
    );
    expect(set.find((c) => c.id === 2)).toMatchObject({ kind: LabelKind.Route, confirmed: true });
  });

  it('marks the standing star when the ways shown (of another star) lead to it by a confirmed way', () => {
    const set = labelCandidates(
      input({ ways: [way(1)], marks: () => ({ aiMade: true, confirmed: true }), waysOf: knowledgeView(7) }),
    );
    expect(set.find((c) => c.id === 1)).toMatchObject({ kind: LabelKind.Current, confirmed: true });
  });

  it('gives the marks the view the ways came from, and marks nothing without it', () => {
    const seen: KnowledgeView[] = [];
    const spy = (v: KnowledgeView): { aiMade: boolean; confirmed: boolean } => {
      seen.push(v);
      return { aiMade: true, confirmed: true };
    };
    labelCandidates(input({ ways: [way(10)], marks: spy, waysOf }));
    expect(seen).toEqual([waysOf]);
    const none = labelCandidates(input({ ways: [way(10)], marks: spy }));
    expect(none.some((c) => c.confirmed !== undefined)).toBe(false);
  });
});

describe('routeOf', () => {
  it('takes the route the author came along', () => {
    const routes = [route(1, [1, 2, 3]), route(2, [5, 4, 1, 6])];
    expect(routeOf(routes, 1, 4, new RouteChoice())?.questionId).toBe(2);
    expect(routeOf(routes, 1, null, new RouteChoice())?.questionId).toBe(2);
  });

  it('takes the last route that goes on, else the last that holds the star', () => {
    const choice = new RouteChoice();
    expect(routeOf([route(1, [1, 2]), route(2, [1, 3])], 1, null, choice)?.questionId).toBe(2);
    expect(routeOf([route(1, [1, 2]), route(2, [3, 1])], 1, null, choice)?.questionId).toBe(1);
    expect(routeOf([route(1, [2, 1]), route(2, [3, 1])], 1, null, choice)?.questionId).toBe(2);
  });

  it('has none for a star on no route', () => {
    expect(routeOf([route(1, [2, 3])], 1, null, new RouteChoice())).toBeNull();
  });
});

describe('LABEL_RULES', () => {
  it('names 16 ways in full mode and 6 in simple, at 13 and 12 px', () => {
    expect(LABEL_RULES.full).toMatchObject({ maxWays: 16, fontPx: 13 });
    expect(LABEL_RULES.simple).toMatchObject({ maxWays: 6, fontPx: 12 });
  });
});
