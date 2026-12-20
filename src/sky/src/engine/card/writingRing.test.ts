import { describe, expect, it } from 'vitest';
import { LoaderPose } from '../../game/card/loaderPose';
import { grownCapacity, RING_FIRST_CAPACITY, writeInstance } from './writingRing';

describe('grownCapacity', () => {
  it('keeps the capacity while the writings fit', () => {
    expect(grownCapacity(RING_FIRST_CAPACITY, RING_FIRST_CAPACITY)).toBe(RING_FIRST_CAPACITY);
    expect(grownCapacity(RING_FIRST_CAPACITY, 0)).toBe(RING_FIRST_CAPACITY);
  });

  it('doubles until they fit', () => {
    expect(grownCapacity(8, 9)).toBe(16);
    expect(grownCapacity(8, 17)).toBe(32);
    expect(grownCapacity(8, 64)).toBe(64);
  });
});

describe('writeInstance', () => {
  it('puts the star and the pose where the shader reads them, instance by instance', () => {
    const centres = new Float32Array(8);
    const poses = new Float32Array(8);
    const pose = Object.assign(new LoaderPose(), { arc: 0.5, radius: 2, ringAlpha: 0.25, burst: -1 });
    writeInstance(centres, poses, 1, { x: 1, y: 2, z: 3, radius: 4 }, pose);
    expect(Array.from(centres)).toEqual([0, 0, 0, 0, 1, 2, 3, 4]);
    expect(Array.from(poses)).toEqual([0, 0, 0, 0, 0.5, 2, 0.25, -1]);
  });
});
