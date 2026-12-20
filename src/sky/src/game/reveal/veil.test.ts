import { describe, expect, it } from 'vitest';
import type { ConstellationInfo, SkySnapshot, StarInfo } from '../core/model';
import { StarStore, type Star } from '../sky/stars';
import { veiledStars } from './veil';

const info = (id: number, visited = false): StarInfo => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: 1,
  visited,
});

const constellation = (questionId: number, steps: number[]): ConstellationInfo => ({
  questionId,
  question: `question ${String(questionId)}`,
  steps,
});

const skyOf = (
  constellations: ConstellationInfo[],
  stars: StarInfo[],
  standingAt: number | null = null,
): SkySnapshot => ({ constellations, stars, standingAt });

describe('veiledStars', () => {
  it('veils the steps of the shown constellation, each once, in route order', () => {
    const sky = skyOf(
      [constellation(1, [4, 2, 4, 3])],
      [2, 3, 4].map((id) => info(id)),
    );
    expect(veiledStars(sky, 1)).toEqual([4, 2, 3]);
  });

  it('veils nothing of a constellation the sky does not have', () => {
    expect(veiledStars(skyOf([constellation(1, [2])], [info(2)]), 9)).toEqual([]);
  });

  it('does not veil visited stars', () => {
    const sky = skyOf([constellation(1, [1, 2, 3])], [info(1), info(2, true), info(3)]);
    expect(veiledStars(sky, 1)).toEqual([1, 3]);
  });

  it('does not veil stars of other constellations', () => {
    const sky = skyOf(
      [constellation(1, [1, 2, 3]), constellation(2, [3, 4]), constellation(3, [1])],
      [1, 2, 3, 4].map((id) => info(id)),
    );
    expect(veiledStars(sky, 1)).toEqual([2]);
    expect(veiledStars(sky, 2)).toEqual([4]);
  });

  it('never veils the current star, visited or not', () => {
    const sky = skyOf([constellation(1, [1, 2])], [info(1), info(2)], 1);
    expect(veiledStars(sky, 1)).toEqual([2]);
    const alone = skyOf([constellation(1, [5])], [info(5)], 5);
    expect(veiledStars(alone, 1)).toEqual([]);
  });

  it('veils a star the snapshot already holds, and the store then hides it from all() and threads()', () => {
    const sky = skyOf(
      [constellation(1, [1, 2, 3])],
      [1, 2, 3].map((id) => info(id)),
      1,
    );
    const place = (id: number): Star => ({ ...info(id), position: [id, 0, 0] });
    const store = new StarStore();
    store.put('sky', {
      stars: [1, 2, 3].map(place),
      threads: [
        { from: 1, to: 2, family: null },
        { from: 2, to: 3, family: null },
      ],
    });
    store.veil(veiledStars(sky, 1));
    expect(store.all().map((s) => s.id)).toEqual([1]);
    expect(store.threads()).toEqual([]);
    expect(store.get(3)).toBeDefined();
    store.unveil(2);
    expect(store.all().map((s) => s.id)).toEqual([1, 2]);
    expect(store.threads()).toEqual([{ from: 1, to: 2, family: null }]);
  });
});
