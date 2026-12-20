import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import type { Projector, ScreenPoint } from '../labels/labels';
import type { KnowledgeId } from '../core/model';
import type { Star } from '../sky/stars';
import { starInfo, way } from '../core/testing';
import type { Vec3 } from '../core/vec';
import type { Level } from '../camera/views';
import { WayAim } from './wayAim';
import { wayEndOnScreen, wayProjector } from './wayProjector';
import type { WaysShown } from '../sky/ways';

/** An eye at the origin looking down -z, 100 px per world unit at depth 1, on an 800 x 600 canvas. */
const eye: Projector = {
  viewport: { width: 800, height: 600 },
  project(position: Vec3, into: ScreenPoint): boolean {
    const depth = -position[2];
    if (depth <= 0.1) return false;
    into.x = 400 + (position[0] / depth) * 100;
    into.y = 300 - (position[1] / depth) * 100;
    into.depth = depth;
    into.scale = 100 / depth;
    return true;
  },
};

const at = (x: number, y: number, z: number): Vec3 => [x, y, z];

describe('wayEndOnScreen', () => {
  it('gives the screen point of an end in front of the eye', () => {
    expect(wayEndOnScreen(eye, at(0, 0, -10), at(10, 0, -10))).toEqual({ x: 500, y: 300 });
  });

  it('gives the visible end of the segment for an end behind the eye', () => {
    const end = wayEndOnScreen(eye, at(0, 0, -10), at(10, 0, 10));
    expect(end).not.toBeNull();
    // The thread leaves to the right and level with the star: the end lies right of the star, on its row.
    expect(end?.x ?? 0).toBeGreaterThan(500);
    expect(end?.y).toBeCloseTo(300);
  });

  it('keeps the direction of a segment cut above the star', () => {
    const end = wayEndOnScreen(eye, at(0, 0, -10), at(0, 10, 10));
    expect(end?.x).toBeCloseTo(400);
    expect(end?.y ?? 0).toBeLessThan(0);
  });

  it('has no end when the star is behind the eye itself', () => {
    expect(wayEndOnScreen(eye, at(0, 0, 10), at(0, 0, 20))).toBeNull();
  });
});

const place = new Map<KnowledgeId, Vec3>([
  [1, at(0, 0, -10)],
  [2, at(5, 0, -10)],
  [3, at(0, 5, -10)],
  [4, at(0, 0, 10)],
  [5, at(60, 0, -10)],
]);
const stars = {
  get: (id: KnowledgeId): Star | undefined => {
    const position = place.get(id);
    return position === undefined ? undefined : { ...starInfo(id), position };
  },
};

function sky(shown: number[] | null, standing: number | null = 1, level: Level = 'star') {
  const ways: WaysShown | null =
    shown === null ? null : { ways: shown.map((to) => way(to)), remaining: 0, canPage: false };
  return {
    level: signal(level),
    standingAt: signal(standing),
    ways: signal(ways),
  };
}

describe('wayProjector', () => {
  it('is at star level only at the distance of a star', () => {
    expect(wayProjector(sky([2]), stars, () => eye).atStarLevel()).toBe(true);
    expect(wayProjector(sky([2], 1, 'constellation'), stars, () => eye).atStarLevel()).toBe(false);
    expect(wayProjector(sky([2], null), stars, () => eye).atStarLevel()).toBe(false);
  });

  it('has no star level before the engine exists', () => {
    const early = wayProjector(sky([2]), stars, () => null);
    expect(early.atStarLevel()).toBe(false);
    expect(early.currentStar()).toBeNull();
  });

  it('puts the current star on the screen, off screen too, and has none behind the eye', () => {
    expect(wayProjector(sky([2]), stars, () => eye).currentStar()).toEqual({ x: 400, y: 300 });
    expect(wayProjector(sky([2], 5), stars, () => eye).currentStar()).toEqual({ x: 1000, y: 300 });
    expect(wayProjector(sky([2], 4), stars, () => eye).currentStar()).toBeNull();
    expect(wayProjector(sky([2], 99), stars, () => eye).currentStar()).toBeNull();
  });

  it('lists the ends of the ways shown now, skipping a way the sky does not have', () => {
    const ends = wayProjector(sky([2, 3, 99]), stars, () => eye).wayEnds();
    expect(ends.map(({ to }) => to)).toEqual([2, 3]);
    expect(ends[0]?.at).toEqual({ x: 450, y: 300 });
    expect(wayProjector(sky(null), stars, () => eye).wayEnds()).toEqual([]);
  });

  it('leaves out a way to a star the fog has not reached yet', () => {
    const hiding = { get: (id: number) => stars.get(id), isHidden: (id: number) => id === 3 };
    const ends = wayProjector(sky([2, 3]), hiding, () => eye).wayEnds();
    expect(ends.map(({ to }) => to)).toEqual([2]);
  });

  it('lists an end behind the eye by where its thread leaves the screen', () => {
    const [end] = wayProjector(sky([4]), stars, () => eye).wayEnds();
    expect(end?.to).toBe(4);
    expect(end?.at.y).toBeCloseTo(300);
  });

  it('feeds WayAim: a touch on a thread names its way, one off the threads names none, off the level none', () => {
    const state = sky([2, 3]);
    const aim = new WayAim(wayProjector(state, stars, () => eye));
    expect(aim.at({ x: 470, y: 305 })).toBe(2);
    expect(aim.at({ x: 405, y: 260 })).toBe(3);
    expect(aim.at({ x: 100, y: 500 })).toBeNull();
    state.level.value = 'sky';
    expect(aim.at({ x: 470, y: 305 })).toBeNull();
  });

  it('names a thread with the current star off screen, after a pan', () => {
    // Star 5 is at x = 1000, past the right edge; its thread to star 2 runs back across the screen.
    const aim = new WayAim(wayProjector(sky([2], 5), stars, () => eye));
    expect(aim.at({ x: 700, y: 300 })).toBe(2);
    expect(aim.at({ x: 700, y: 500 })).toBeNull();
  });
});
