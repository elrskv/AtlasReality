import { describe, expect, it } from 'vitest';
import { WayAim, wayByDirection, type WayEnd, type WayProjector } from './wayAim';

const origin = { x: 200, y: 400 };
const end = (to: number, x: number, y: number): WayEnd => ({ to, at: { x, y } });
const up = end(1, 200, 100);
const right = end(2, 500, 400);
const down = end(3, 200, 700);

describe('wayByDirection', () => {
  it('chooses the way with the smallest angle to the touch, not the nearest end', () => {
    // The touch is far up and a little right: «up» is at 0.1 rad, «right» at 1.47 rad.
    expect(wayByDirection(origin, { x: 230, y: 50 }, [right, up, down])).toEqual({ kind: 'way', to: 1 });
    expect(wayByDirection(origin, { x: 390, y: 380 }, [right, up, down])).toEqual({ kind: 'way', to: 2 });
  });

  it('does not need to hit the thread: any touch picks the best direction', () => {
    expect(wayByDirection(origin, { x: 10, y: 10 }, [right, up])).toEqual({ kind: 'way', to: 1 });
  });

  it('gives an equal angle to the end nearer the touch', () => {
    const near = end(5, 300, 400);
    const far = end(6, 600, 400);
    expect(wayByDirection(origin, { x: 560, y: 400 }, [near, far])).toEqual({ kind: 'way', to: 6 });
    expect(wayByDirection(origin, { x: 330, y: 400 }, [far, near])).toEqual({ kind: 'way', to: 5 });
  });

  it('clears the choice within 24 px of the current star, and only there', () => {
    expect(wayByDirection(origin, { x: 215, y: 410 }, [up])).toEqual({ kind: 'clear' });
    expect(wayByDirection(origin, origin, [up])).toEqual({ kind: 'clear' });
    expect(wayByDirection(origin, { x: 200, y: 375 }, [up])).toEqual({ kind: 'way', to: 1 });
  });

  it('clears the choice at a star without ways (clarification 28)', () => {
    expect(wayByDirection(origin, { x: 300, y: 400 }, [])).toEqual({ kind: 'clear' });
    expect(wayByDirection(origin, origin, [])).toEqual({ kind: 'clear' });
  });

  it('takes an end behind the eye as given: the visible end of the cut segment', () => {
    // The star is behind the eye; the port gives where the thread leaves the screen (the left edge).
    const cut = end(7, 0, 380);
    expect(wayByDirection(origin, { x: 20, y: 390 }, [up, cut])).toEqual({ kind: 'way', to: 7 });
  });

  it('measures the angle across the seam of the circle', () => {
    const leftBelow = end(9, 100, 401);
    const slightlyAbove = end(10, 100, 380);
    expect(wayByDirection(origin, { x: 50, y: 420 }, [slightlyAbove, leftBelow])).toEqual({
      kind: 'way',
      to: 9,
    });
  });
});

function projector(parts: Partial<WayProjector>): WayProjector {
  return {
    atStarLevel: () => true,
    currentStar: () => origin,
    wayEnds: () => [up, right],
    ...parts,
  };
}

describe('WayAim', () => {
  it('chooses a new way at each touch', () => {
    const aim = new WayAim(projector({}));
    expect(aim.at({ x: 200, y: 50 })).toEqual({ kind: 'way', to: 1 });
    expect(aim.at({ x: 450, y: 400 })).toEqual({ kind: 'way', to: 2 });
    expect(aim.at({ x: 200, y: 50 })).toEqual({ kind: 'way', to: 1 });
  });

  it('is null when not at the level of a star', () => {
    expect(new WayAim(projector({ atStarLevel: () => false })).at({ x: 200, y: 50 })).toBeNull();
  });

  it('is null when the current star is off the screen', () => {
    expect(new WayAim(projector({ currentStar: () => null })).at({ x: 200, y: 50 })).toBeNull();
  });

  it('clears when no way is drawn, and near the star', () => {
    expect(new WayAim(projector({ wayEnds: () => [] })).at({ x: 200, y: 50 })).toEqual({ kind: 'clear' });
    expect(new WayAim(projector({})).at({ x: 205, y: 405 })).toEqual({ kind: 'clear' });
  });
});
