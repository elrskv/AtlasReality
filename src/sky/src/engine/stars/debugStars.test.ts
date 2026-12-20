import { describe, expect, it } from 'vitest';
import type { ScreenPoint } from '../../game/labels/labels';
import type { KnowledgeId } from '../../game/core/model';
import type { Vec3 } from '../../game/core/vec';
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
      const at: Record<number, Vec3> = {
        1: [120.4, 300.6, 5],
        2: [10, 10, -1],
        3: [900, 10, 5],
        5: [-3, 10, 5],
        6: [10, -3, 5],
        7: [10, 650, 5],
        8: [799.4, 599.4, 5],
        9: [799.6, 10, 5],
        10: [10, 599.5, 5],
        11: [-0.4, 0, 5],
      };
      const position = at[id];
      return position === undefined ? undefined : { position };
    },
  },
};

describe('atlasStarAt over a sky with a star in the fog', () => {
  it('has no point for a star the sky does not show yet', () => {
    const read = exposeStarAt(
      { ...source, stars: { ...source.stars, isHidden: (id: KnowledgeId) => id === 1 } },
      '?debug',
      {},
    );
    expect(read?.(1)).toBeNull();
    expect(read?.(8)).toEqual({ x: 799, y: 599 });
  });
});

describe('atlasStarAt', () => {
  it('is not on the page without ?debug', () => {
    const page = {};
    expect(exposeStarAt(source, '?dry', page)).toBeNull();
    expect('atlasStarAt' in page).toBe(false);
  });

  it('gives the star’s point on the screen, or null for an unknown, hidden or off-screen star', () => {
    const page = {};
    const read = exposeStarAt(source, '?dry&debug', page);
    expect(Object.getOwnPropertyDescriptor(page, 'atlasStarAt')?.value).toBe(read);
    expect(read?.(1)).toEqual({ x: 120, y: 301 });
    expect(read?.(2)).toBeNull();
    expect(read?.(3)).toBeNull();
    expect(read?.(4)).toBeNull();
  });

  it('gives null left of, above and below the screen', () => {
    const read = exposeStarAt(source, '?debug', {});
    expect(read?.(5)).toBeNull();
    expect(read?.(6)).toBeNull();
    expect(read?.(7)).toBeNull();
  });

  it('keeps the point on the canvas at its edges: a point that rounds past the last pixel is off it', () => {
    const read = exposeStarAt(source, '?debug', {});
    expect(read?.(8)).toEqual({ x: 799, y: 599 });
    expect(read?.(9)).toBeNull();
    expect(read?.(10)).toBeNull();
    expect(read?.(11)).toEqual({ x: 0, y: 0 });
  });

  it('gives a new object on every call, not the point it works in', () => {
    const read = exposeStarAt(source, '?debug', {});
    const first = read?.(1);
    const second = read?.(8);
    expect(first).not.toBe(second);
    expect(first).toEqual({ x: 120, y: 301 });
  });
});
