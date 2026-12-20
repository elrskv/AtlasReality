import { describe, expect, it } from 'vitest';
import { CROWD_FROM, linkSet, type LinkInput } from './linkSet';
import type { ConstellationInfo, Way } from '../core/model';
import type { Star, StarThread } from './stars';

const star = (id: number, generality = 1, position: Star['position'] = [id * 10, 0, 0]): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality,
  position,
  visited: false,
});

const way = (to: number): Way => ({
  to,
  name: `way ${String(to)}`,
  kind: null,
  family: 'structure',
  label: null,
  claim: null,
  status: null,
  confirmed: true,
});
const thread = (from: number, to: number, family: StarThread['family'] = null): StarThread => ({
  from,
  to,
  family,
});
const sky = (
  ids: readonly number[],
  generality: (id: number) => number = () => 1,
): ReadonlyMap<number, Star> => new Map(ids.map((id) => [id, star(id, generality(id))]));
const constellation = (steps: number[], questionId = 1): ConstellationInfo => ({
  questionId,
  question: 'q?',
  steps,
});

const everyone = sky([1, 2, 3, 4, 5, 6, 7, 8, 9, 100]);
const input = (over: Partial<LinkInput> & Pick<LinkInput, 'threads'>): LinkInput => ({
  star: (id) => everyone.get(id),
  constellations: [],
  standingAt: null,
  ways: [],
  ...over,
});

describe('linkSet: the kind of each link', () => {
  it('draws a step of a route as a route, in the order of the steps, whichever way the thread is written', () => {
    const set = linkSet(
      input({ threads: [thread(2, 1), thread(2, 3)], constellations: [constellation([1, 2, 3])] }),
    );
    expect(set.links.map((l) => [l.kind, l.from, l.to])).toEqual([
      ['route', 1, 2],
      ['route', 2, 3],
    ]);
  });

  it('draws a thread from the current star to a shown way as a way, from the current star', () => {
    const set = linkSet(input({ threads: [thread(5, 1)], standingAt: 1, ways: [way(5)] }));
    expect(set.links).toHaveLength(1);
    expect(set.links[0]).toMatchObject({ kind: 'way', from: 1, to: 5, neighbour: 5 });
  });

  it('draws every other thread as a trail, towards the star the thread led to', () => {
    const set = linkSet(input({ threads: [thread(1, 2, 'cause')], standingAt: 3 }));
    expect(set.links[0]).toMatchObject({ kind: 'trail', from: 1, to: 2, neighbour: 2, place: -1 });
  });

  it('draws a trail for a thread of the current star when the way is not shown', () => {
    const set = linkSet(input({ threads: [thread(1, 2)], standingAt: 1, ways: [way(3)] }));
    expect(set.links[0]?.kind).toBe('trail');
  });

  it('lets a route win over a way, in both directions of the thread', () => {
    const route = [constellation([1, 2])];
    for (const t of [thread(1, 2), thread(2, 1)]) {
      const set = linkSet(input({ threads: [t], constellations: route, standingAt: 1, ways: [way(2)] }));
      expect(set.links.map((l) => l.kind)).toEqual(['route']);
      expect(set.places.size).toBe(0);
      expect(set.links[0]?.place).toBe(-1);
    }
  });

  it('lets a way win over a trail: the same pair is drawn once', () => {
    const set = linkSet(
      input({ threads: [thread(2, 1, 'cause'), thread(1, 2)], standingAt: 1, ways: [way(2)] }),
    );
    expect(set.links.map((l) => l.kind)).toEqual(['way']);
  });

  it('draws a pair of stars once, whichever way its threads are written', () => {
    const set = linkSet(input({ threads: [thread(1, 2), thread(2, 1)] }));
    expect(set.links).toHaveLength(1);
  });

  it('draws a step shared by two constellations once, by the first', () => {
    const set = linkSet(
      input({
        threads: [thread(1, 2), thread(2, 3), thread(2, 4)],
        constellations: [constellation([1, 2, 3], 1), constellation([4, 2, 1], 2)],
      }),
    );
    expect(set.links.map((l) => [l.from, l.to])).toEqual([
      [1, 2],
      [2, 3],
      [4, 2],
    ]);
  });

  it('has no ways without a current star', () => {
    const set = linkSet(input({ threads: [thread(1, 2)], standingAt: null, ways: [way(2)] }));
    expect(set.links.map((l) => l.kind)).toEqual(['trail']);
  });

  it('skips a thread whose star the sky does not have', () => {
    const set = linkSet(input({ threads: [thread(1, 77)] }));
    expect(set.links).toEqual([]);
  });
});

describe('linkSet: many ways', () => {
  const crowd = (n: number): LinkInput => {
    const ids = Array.from({ length: n }, (_, i) => 200 + i);
    const known = sky([1, ...ids]);
    return {
      threads: ids.map((id) => thread(1, id)),
      star: (id) => known.get(id),
      constellations: [],
      standingAt: 1,
      ways: ids.map(way),
    };
  };

  it('is not many at 20 ways and is many at 21', () => {
    expect(CROWD_FROM).toBe(20);
    expect(linkSet(crowd(20)).crowded).toBe(false);
    expect(linkSet(crowd(21)).crowded).toBe(true);
  });

  it('does not count a way drawn as a route', () => {
    const base = crowd(21);
    const known = sky([1, 2, ...base.ways.map((w) => w.to)]);
    const set = linkSet({
      ...base,
      star: (id) => known.get(id),
      threads: [...base.threads, thread(1, 2)],
      constellations: [constellation([1, 2])],
      ways: [...base.ways.slice(0, 20), way(2)],
    });
    expect(set.crowded).toBe(false);
    expect(set.links.filter((l) => l.kind === 'way')).toHaveLength(20);
  });
});

describe('linkSet: the place of a way', () => {
  it('numbers the ways by knowledge, in the order the sky draws them', () => {
    const set = linkSet(
      input({
        threads: [thread(1, 5), thread(1, 3), thread(1, 4)],
        standingAt: 1,
        ways: [way(3), way(4), way(5)],
      }),
    );
    expect(set.places.get(5)).toBe(0);
    expect(set.places.get(3)).toBe(1);
    expect(set.places.get(4)).toBe(2);
    expect(set.links.map((l) => l.place)).toEqual([0, 1, 2]);
  });

  it('gives a trail and a route no place', () => {
    const set = linkSet(
      input({ threads: [thread(1, 2), thread(3, 4)], constellations: [constellation([1, 2])] }),
    );
    expect(set.links.map((l) => l.place)).toEqual([-1, -1]);
    expect(set.places.size).toBe(0);
  });
});

describe('linkSet: the generality that colours a link', () => {
  it('is the neighbour star generality, not the current star', () => {
    const known = sky([1, 5], (id) => (id === 1 ? 1000 : 7));
    const set = linkSet(
      input({ threads: [thread(5, 1)], standingAt: 1, ways: [way(5)], star: (id) => known.get(id) }),
    );
    expect(set.links[0]?.generality).toBe(7);
  });

  it('is the generality of the star a trail led to', () => {
    const known = sky([1, 2], (id) => id * 10);
    const set = linkSet(input({ threads: [thread(1, 2)], star: (id) => known.get(id) }));
    expect(set.links[0]?.generality).toBe(20);
  });

  it('does not depend on the family of the thread', () => {
    const a = linkSet(input({ threads: [thread(1, 2, 'cause')] }));
    const b = linkSet(input({ threads: [thread(1, 2, null)] }));
    expect(a.links[0]?.generality).toBe(b.links[0]?.generality);
  });

  it('has none for a route', () => {
    const set = linkSet(input({ threads: [thread(1, 2)], constellations: [constellation([1, 2])] }));
    expect(set.links[0]?.neighbour).toBeNull();
    expect(set.links[0]?.generality).toBeNull();
  });

  it('is unknown — a neutral link — while the neighbour is a way star not loaded yet (§143)', () => {
    const known = new Map([
      [1, star(1)],
      [5, { ...star(5, 0), guessed: true as const }],
    ]);
    const set = linkSet(
      input({ threads: [thread(1, 5)], standingAt: 1, ways: [way(5)], star: (id) => known.get(id) }),
    );
    expect(set.links[0]?.generality).toBeNull();
  });
});

describe('linkSet: where the lights run', () => {
  const at = (id: number, x: number): Star => star(id, 1, [x, 0, 0]);
  const line = new Map([at(1, 0), at(2, 10), at(3, 40), at(4, 100)].map((s) => [s.id, s] as const));

  it('grows along the steps of a route without a break, from zero in each constellation', () => {
    const set = linkSet(
      input({
        threads: [thread(1, 2), thread(2, 3), thread(3, 4)],
        constellations: [constellation([1, 2, 3], 1), constellation([3, 4], 2)],
        star: (id) => line.get(id),
      }),
    );
    const [one, two, three] = set.links;
    expect([one?.flowFrom, one?.flowTo]).toEqual([0, 10]);
    expect([two?.flowFrom, two?.flowTo]).toEqual([10, 40]);
    expect(two?.flowFrom).toBe(one?.flowTo);
    // 2 > 3 is the first constellation's; 3 > 4 is the second's own step and counts from its own zero.
    expect([three?.kind, three?.flowFrom, three?.flowTo]).toEqual(['route', 0, 60]);
  });

  it('counts a step whose thread is not shown into the distance', () => {
    const set = linkSet(
      input({
        threads: [thread(2, 3)],
        constellations: [constellation([1, 2, 3])],
        star: (id) => line.get(id),
      }),
    );
    expect([set.links[0]?.flowFrom, set.links[0]?.flowTo]).toEqual([10, 40]);
  });

  it('runs a way from the current star to the neighbour, and holds a trail still', () => {
    const set = linkSet(
      input({
        threads: [thread(2, 1), thread(3, 4)],
        standingAt: 1,
        ways: [way(2)],
        star: (id) => line.get(id),
      }),
    );
    expect([set.links[0]?.flowFrom, set.links[0]?.flowTo]).toEqual([0, 10]);
    expect([set.links[1]?.flowFrom, set.links[1]?.flowTo]).toEqual([0, 0]);
  });

  it('gives one knowledge one phase, between 0 and 1', () => {
    const a = linkSet(input({ threads: [thread(1, 2)] }));
    const b = linkSet(input({ threads: [thread(3, 2)] }));
    expect(a.links[0]?.phase).toBe(b.links[0]?.phase);
    expect(a.links[0]?.phase).toBeGreaterThanOrEqual(0);
    expect(a.links[0]?.phase).toBeLessThan(1);
  });
});
