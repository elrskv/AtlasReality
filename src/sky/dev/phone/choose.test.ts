import { describe, expect, it } from 'vitest';
import { segmentDistance, wayByDirection, wayUnderTap } from './choose';

const origin = { x: 100, y: 100 };

describe('probe 029: choosing a way by touch', () => {
  it('measures the distance to a segment, to its end beyond the segment', () => {
    expect(segmentDistance({ x: 50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(10);
    expect(segmentDistance({ x: 130, y: 40 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(50);
  });

  it('picks the way under a tap, or none beyond the reach', () => {
    const ends = [
      { x: 200, y: 100 },
      { x: 100, y: 200 },
    ];
    expect(wayUnderTap(origin, { x: 150, y: 110 }, ends, 26)).toBe(0);
    expect(wayUnderTap(origin, { x: 90, y: 150 }, ends, 26)).toBe(1);
    expect(wayUnderTap(origin, { x: 300, y: 20 }, ends, 26)).toBe(-1);
  });

  it('picks the way nearest by direction wherever the tap lies', () => {
    const ends = [{ x: 200, y: 100 }, { x: 100, y: 200 }, null];
    expect(wayByDirection(origin, { x: 500, y: 120 }, ends)).toBe(0);
    expect(wayByDirection(origin, { x: 90, y: 480 }, ends)).toBe(1);
  });

  it('ignores an end on top of the origin and wraps the angle around', () => {
    const ends = [
      { x: 101, y: 100 },
      { x: 0, y: 99 },
      { x: 0, y: 101 },
    ];
    expect(wayByDirection(origin, { x: 0, y: 100 }, ends)).toBeGreaterThan(0);
    expect(wayByDirection(origin, origin, [{ x: 101, y: 100 }])).toBe(-1);
  });
});
