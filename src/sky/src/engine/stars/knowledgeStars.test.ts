import { describe, expect, it } from 'vitest';
import {
  type BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  type Object3D,
} from 'three/webgpu';
import type { KnowledgeId } from '../../game/core/model';
import type { Star } from '../../game/sky/stars';
import { RevealBook } from '../core/ignition';
import { KnowledgeStars } from './knowledgeStars';
import { sameSet } from './litSet';

function star(id: number, visited = false): Star {
  return {
    id,
    name: `K${String(id)}`,
    kind: null,
    largeArea: null,
    generality: 5,
    position: [id, 0, 0],
    visited,
  };
}

/** The per-instance buffer `name` of the sphere the stars are drawn with. */
function buffer(stars: KnowledgeStars, name: string): InstancedBufferAttribute {
  const found: Object3D[] = [];
  stars.object.traverse((each) => {
    if (each instanceof InstancedMesh) found.push(each);
  });
  const body = found[0];
  if (!(body instanceof Mesh)) throw new Error('no sphere');
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- three's `instanceof Mesh` narrows to a Mesh of `any`.
  const geometry: BufferGeometry = body.geometry;
  const attribute = geometry.getAttribute(name);
  if (!(attribute instanceof InstancedBufferAttribute)) throw new Error(`no ${name}`);
  return attribute;
}

/** The burning flag (w of the tint) of every instance. */
function burning(stars: KnowledgeStars, count: number): number[] {
  const tints = buffer(stars, 'tint');
  return Array.from({ length: count }, (_, i) => tints.array[i * 4 + 3] ?? NaN);
}

function version(stars: KnowledgeStars): number {
  return buffer(stars, 'tint').version;
}

const stars = [star(1), star(2, true), star(3), star(4)];
const make = (): KnowledgeStars => new KnowledgeStars(16, new RevealBook(), 'sphere');

describe('lit stars', () => {
  it('burn without a visit, only the members of the set', () => {
    const sky = make();
    sky.show(stars, new Set<KnowledgeId>([1, 3]));
    expect(burning(sky, 4)).toEqual([1, 1, 1, 0]);
  });

  it('go back to their own state when the set empties', () => {
    const sky = make();
    sky.show(stars, new Set<KnowledgeId>([1, 3]));
    sky.show(stars, new Set<KnowledgeId>());
    expect(burning(sky, 4)).toEqual([0, 1, 0, 0]);
  });

  it('are none by default', () => {
    const sky = make();
    sky.show(stars);
    expect(burning(sky, 4)).toEqual([0, 1, 0, 0]);
  });

  it('are ignored for a knowledge the sky does not show', () => {
    const sky = make();
    sky.show(stars, new Set<KnowledgeId>([99]));
    expect(burning(sky, 4)).toEqual([0, 1, 0, 0]);
  });

  it('do not catch fire: no flash for a star that is only lit', () => {
    const sky = make();
    sky.show(stars, new Set<KnowledgeId>([1]));
    expect(buffer(sky, 'reveal').array[0]).toBeLessThan(-1000);
  });

  it('rewrite the buffer on a show, and sameSet tells when that is not needed', () => {
    const sky = make();
    sky.show(stars, new Set<KnowledgeId>([1]));
    const before = version(sky);
    sky.show(stars, new Set<KnowledgeId>([1, 2]));
    expect(version(sky)).toBeGreaterThan(before);
  });
});

describe('sameSet', () => {
  it('compares by members, not by object', () => {
    expect(sameSet(new Set([1, 2]), new Set([2, 1]))).toBe(true);
    expect(sameSet(new Set([1, 2]), new Set([1, 3]))).toBe(false);
    expect(sameSet(new Set([1]), new Set([1, 2]))).toBe(false);
    const one = new Set([1]);
    expect(sameSet(one, one)).toBe(true);
    expect(sameSet(new Set(), new Set())).toBe(true);
  });
});
