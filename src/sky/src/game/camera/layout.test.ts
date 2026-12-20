import { describe, expect, it } from 'vitest';
import { compassAt, depthOf, MIN_GAP, skyBatch, waysBatch } from './layout';
import type { SkySnapshot } from '../core/model';
import type { Star } from '../sky/stars';
import { emptySky, starInfo, way } from '../core/testing';
import { distance, dot, length, sub, type Vec3 } from '../core/vec';

const sky: SkySnapshot = {
  constellations: [
    { questionId: 1, question: 'first', steps: [1, 2, 3] },
    { questionId: 2, question: 'second', steps: [3, 4] },
  ],
  stars: [starInfo(1, 5), starInfo(2, 2_000), starInfo(3, 40, true), starInfo(4), starInfo(5), starInfo(6)],
  standingAt: null,
};

const positionOf = (stars: readonly Star[], id: number): Vec3 => {
  const found = stars.find((s) => s.id === id);
  if (found === undefined) throw new Error(`no star ${String(id)}`);
  return found.position;
};

const noneTooClose = (points: readonly Vec3[]): boolean =>
  points.every((p, i) => points.every((q, j) => i === j || distance(p, q) >= MIN_GAP - 1e-9));

describe('depthOf', () => {
  it('puts general knowledge nearer the core than particular knowledge', () => {
    expect(depthOf(2_000)).toBeLessThan(depthOf(50));
    expect(depthOf(50)).toBeLessThan(depthOf(0));
    expect(depthOf(1e9)).toBe(depthOf(2_000));
    expect(depthOf(-5)).toBe(depthOf(0));
  });
});

describe('skyBatch', () => {
  it('places every star once, none on another', () => {
    const batch = skyBatch(sky);
    expect(batch.stars.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(noneTooClose(batch.stars.map((s) => s.position))).toBe(true);
  });

  it('threads each route in order; a star shared by two routes stands once', () => {
    const { threads } = skyBatch(sky);
    expect(threads.map((t) => [t.from, t.to])).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(threads.every((t) => t.family === null)).toBe(true);
  });

  it('stands general knowledge deeper than particular', () => {
    const { stars } = skyBatch(sky);
    expect(length(positionOf(stars, 2))).toBeLessThan(length(positionOf(stars, 1)));
  });

  it('keeps the visited mark', () => {
    expect(skyBatch(sky).stars.find((s) => s.id === 3)?.visited).toBe(true);
  });

  it('shows nothing on an empty sky', () => {
    expect(skyBatch(emptySky)).toEqual({ stars: [], threads: [] });
  });

  it('keeps a crowd apart', () => {
    const crowd: SkySnapshot = {
      constellations: [{ questionId: 1, question: 'q', steps: Array.from({ length: 30 }, (_, i) => i + 1) }],
      stars: Array.from({ length: 60 }, (_, i) => starInfo(i + 1, 0)),
      standingAt: null,
    };
    expect(noneTooClose(skyBatch(crowd).stars.map((s) => s.position))).toBe(true);
  });
});

describe('compassAt', () => {
  it('gives three axes at right angles, outward pointing away from the centre', () => {
    const { right, up, outward } = compassAt([100, 20, 50]);
    expect(Math.abs(dot(right, up))).toBeLessThan(1e-9);
    expect(Math.abs(dot(up, outward))).toBeLessThan(1e-9);
    expect(dot(outward, [100, 20, 50])).toBeGreaterThan(0);
    expect(up[1]).toBeGreaterThan(0);
  });

  it('copes with a star straight above the centre', () => {
    const { up } = compassAt([0, 300, 0]);
    expect(length(up)).toBeCloseTo(1);
  });
});

describe('waysBatch', () => {
  const origin: Star = { ...starInfo(1), position: [0, 0, 300] };
  const nothingKnown = (): undefined => undefined;

  it('puts each way on its family side of the compass', () => {
    const ways = [way(2, 'explanation'), way(3, 'structure'), way(4, 'cause'), way(5, 'application')];
    const { stars } = waysBatch(origin, ways, nothingKnown, [origin.position]);
    const { right, up } = compassAt(origin.position);
    const side = (id: number): Vec3 => sub(positionOf(stars, id), origin.position);
    expect(dot(side(2), up)).toBeGreaterThan(0);
    expect(dot(side(3), up)).toBeLessThan(0);
    expect(dot(side(4), right)).toBeLessThan(0);
    expect(dot(side(5), right)).toBeGreaterThan(0);
  });

  it('leaves a known star where it stands', () => {
    const known: Star = { ...starInfo(7), position: [9, 9, 9] };
    const { stars, threads } = waysBatch(
      origin,
      [way(7, 'history')],
      (id) => (id === 7 ? known : undefined),
      [],
    );
    expect(stars).toEqual([known]);
    expect(threads).toEqual([{ from: 1, to: 7, family: 'history' }]);
  });

  it('fans ways of one family and fog ways apart', () => {
    const ways = [way(2, 'cause'), way(3, 'cause'), way(4, 'cause'), way(5), way(6), way(7)];
    const { stars } = waysBatch(origin, ways, nothingKnown, [origin.position]);
    expect(noneTooClose([origin.position, ...stars.map((s) => s.position)])).toBe(true);
    expect(stars.every((s) => !s.visited)).toBe(true);
  });
});
