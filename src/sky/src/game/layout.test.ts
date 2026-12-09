import { describe, expect, it } from 'vitest';
import { layoutSky, nearStar, overview, startView, type Vec3 } from './layout';
import type { SkySnapshot, StarInfo } from './model';
import { emptySky } from './testing';

const star = (id: number, visited = false): StarInfo => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: id,
  visited,
});

const sky: SkySnapshot = {
  constellations: [
    { questionId: 1, question: 'first', steps: [1, 2, 3] },
    { questionId: 2, question: 'second', steps: [3, 4] },
  ],
  stars: [star(1), star(2), star(3, true), star(4), star(5), star(6)],
  standingAt: null,
};

const length = (v: Vec3): number => Math.hypot(...v);
const same = (a: Vec3, b: Vec3): boolean => a.every((x, i) => x === b[i]);

describe('layoutSky', () => {
  it('places every star once, in the order of the snapshot', () => {
    const layout = layoutSky(sky);
    expect(layout.stars.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6]);
    const positions = layout.stars.map((s) => s.position.join());
    expect(new Set(positions).size).toBe(positions.length);
  });

  it('threads each route in order, a star shared by two routes standing once', () => {
    const layout = layoutSky(sky);
    expect(layout.threads).toHaveLength(3);
    expect(layout.threads.every((t) => t.family === null)).toBe(true);
    const at = (id: number): Vec3 => layout.stars.find((s) => s.id === id)?.position ?? [0, 0, 0];
    const [first, second, shared] = layout.threads;
    expect(first !== undefined && same(first.from, at(1)) && same(first.to, at(2))).toBe(true);
    expect(second !== undefined && same(second.to, at(3))).toBe(true);
    expect(shared !== undefined && same(shared.from, at(3)) && same(shared.to, at(4))).toBe(true);
  });

  it('carries what the engine draws', () => {
    const placed = layoutSky(sky).stars.find((s) => s.id === 3);
    expect(placed).toMatchObject({ visited: true, generality: 3, largeArea: null });
  });

  it('keeps stars outside routes off the centre', () => {
    const loose = layoutSky(sky).stars.filter((s) => s.id > 4);
    expect(loose.every((s) => length(s.position) > 0)).toBe(true);
  });

  it('places a one-step route at its centre', () => {
    const one: SkySnapshot = {
      ...emptySky,
      constellations: [{ questionId: 1, question: 'q', steps: [1] }],
      stars: [star(1)],
    };
    const layout = layoutSky(one);
    expect(layout.threads).toHaveLength(0);
    expect(length(layout.stars[0]?.position ?? [0, 0, 0])).toBeGreaterThan(0);
  });
});

describe('views', () => {
  it('overview looks at the centre from outside every star', () => {
    const layout = layoutSky(sky);
    const view = overview(layout);
    expect(view.target).toEqual([0, 0, 0]);
    const farthest = Math.max(...layout.stars.map((s) => length(s.position)));
    expect(length(view.eye)).toBeGreaterThan(farthest);
  });

  it('near a star looks at it from close by', () => {
    const placed = layoutSky(sky).stars[0];
    expect(placed).toBeDefined();
    if (placed === undefined) return;
    const view = nearStar(placed);
    expect(view.target).toEqual(placed.position);
    const gap = Math.hypot(...view.eye.map((x, i) => x - (placed.position[i] ?? 0)));
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(100);
  });

  it('a star at the very centre still gets a view', () => {
    const view = nearStar({ id: 1, position: [0, 0, 0], largeArea: null, visited: false, generality: 1 });
    expect(view.eye.every(Number.isFinite)).toBe(true);
  });

  it('starts over the sky, or at the first burning star when asked', () => {
    const layout = layoutSky(sky);
    expect(startView(layout, 'sky')).toEqual(overview(layout));
    const burning = layout.stars.find((s) => s.id === 3);
    expect(burning && startView(layout, 'star')).toEqual(burning && nearStar(burning));
  });

  it('falls back to the first star, and to the overview of an empty sky', () => {
    const cold = layoutSky({ ...sky, stars: sky.stars.map((s) => ({ ...s, visited: false })) });
    const first = cold.stars[0];
    expect(first && startView(cold, 'star')).toEqual(first && nearStar(first));
    const empty = layoutSky(emptySky);
    expect(startView(empty, 'star')).toEqual(overview(empty));
  });
});
