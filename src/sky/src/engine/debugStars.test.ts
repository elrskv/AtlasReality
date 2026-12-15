import { describe, expect, it } from 'vitest';
import type { ScreenPoint } from '../game/labels';
import type { KnowledgeId } from '../game/model';
import type { Vec3 } from '../game/vec';
import { exposeStarAt, type StarsOnScreen } from './debugStars';

/** A screen 800×600 where a point lands at its x and y; a point with z < 0 is behind the eye. */
const source: StarsOnScreen = {
  projector: {
    viewport: { width: 800, height: 600 },
    project: (position: Vec3, into: ScreenPoint) => {
      if (position[2] < 0) return false;
      into.x = position[0];
      into.y = position[1];
      return true;
    },
  },
  stars: {
    get: (id: KnowledgeId) => {
      const at: Record<number, Vec3> = { 1: [120.4, 300.6, 5], 2: [10, 10, -1], 3: [900, 10, 5] };
      const position = at[id];
      return position === undefined ? undefined : { position };
    },
  },
};

describe('atlasStarAt', () => {
  it('is not on the page without ?debug', () => {
    const page = {};
    expect(exposeStarAt(source, '?dry', page)).toBeNull();
    expect('atlasStarAt' in page).toBe(false);
  });

  it('gives the star’s point on the screen, or null for an unknown, hidden or off-screen star', () => {
    const page = {};
    const read = exposeStarAt(source, '?dry&debug', page);
    expect('atlasStarAt' in page).toBe(true);
    expect(read?.(1)).toEqual({ x: 120, y: 301 });
    expect(read?.(2)).toBeNull();
    expect(read?.(3)).toBeNull();
    expect(read?.(4)).toBeNull();
  });
});
