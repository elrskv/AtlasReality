import { describe, expect, it } from 'vitest';
import { THREAD_RADIUS, WayAim, wayByThread, type WayEnd, type WayProjector } from './wayAim';

const origin = { x: 200, y: 400 };
const end = (to: number, x: number, y: number): WayEnd => ({ to, at: { x, y } });
const up = end(1, 200, 100);
const right = end(2, 500, 400);

describe('wayByThread', () => {
  it('takes the way whose thread passes by the tap, measured to the segment', () => {
    expect(wayByThread(origin, { x: 210, y: 250 }, [right, up])).toBe(1);
    expect(wayByThread(origin, { x: 350, y: 390 }, [up, right])).toBe(2);
  });

  it('measures to the end of the segment, not to the line beyond it', () => {
    // Above the end of «up»: 30 px past it on the same line, the line is under the tap, the segment is not.
    expect(wayByThread(origin, { x: 200, y: 70 }, [up])).toBeNull();
    expect(wayByThread(origin, { x: 200, y: 85 }, [up])).toBe(1);
    // Behind the star, the other way from the thread.
    expect(wayByThread(origin, { x: 200, y: 440 }, [up])).toBeNull();
  });

  it('takes the nearest of two threads', () => {
    // In the corner between them both threads are within the radius; the nearer one wins.
    expect(wayByThread(origin, { x: 222, y: 380 }, [up, right])).toBe(2);
    expect(wayByThread(origin, { x: 220, y: 378 }, [right, up])).toBe(1);
  });

  it('takes a thread nearer than 26 px, and not one at exactly 26', () => {
    expect(THREAD_RADIUS).toBe(26);
    expect(wayByThread(origin, { x: 300, y: 425.5 }, [right])).toBe(2);
    expect(wayByThread(origin, { x: 300, y: 426 }, [right])).toBeNull();
    expect(wayByThread(origin, { x: 300, y: 374.5 }, [right])).toBe(2);
    expect(wayByThread(origin, { x: 300, y: 374 }, [right])).toBeNull();
  });

  it('is null for no ways', () => {
    expect(wayByThread(origin, { x: 300, y: 400 }, [])).toBeNull();
    expect(wayByThread(origin, origin, [])).toBeNull();
  });

  it('takes an end behind the eye as given: the visible end of the cut segment', () => {
    // The star is behind the eye; the port gives where the thread leaves the screen (the left edge).
    const cut = end(7, 0, 380);
    expect(wayByThread(origin, { x: 100, y: 390 }, [up, cut])).toBe(7);
    expect(wayByThread(origin, { x: 0, y: 340 }, [cut])).toBeNull();
  });

  it('names no thread for a tap beside the current star, where every thread starts', () => {
    expect(wayByThread(origin, { x: 215, y: 405 }, [up, right])).toBeNull();
    expect(wayByThread(origin, { x: 200, y: 375 }, [up])).toBeNull();
    expect(wayByThread(origin, { x: 200, y: 374 }, [up])).toBe(1);
  });

  it('copes with a thread that has no length', () => {
    const still = end(8, 200, 400);
    expect(wayByThread(origin, { x: 260, y: 400 }, [still])).toBeNull();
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
  it('names a way at each touch on a thread', () => {
    const aim = new WayAim(projector({}));
    expect(aim.at({ x: 210, y: 200 })).toBe(1);
    expect(aim.at({ x: 400, y: 410 })).toBe(2);
    expect(aim.at({ x: 210, y: 200 })).toBe(1);
  });

  it('is null off every thread, and when no way is drawn', () => {
    expect(new WayAim(projector({})).at({ x: 400, y: 200 })).toBeNull();
    expect(new WayAim(projector({ wayEnds: () => [] })).at({ x: 200, y: 200 })).toBeNull();
  });

  it('is null when not at the level of a star', () => {
    expect(new WayAim(projector({ atStarLevel: () => false })).at({ x: 200, y: 200 })).toBeNull();
  });

  it('is null when the current star is off the screen', () => {
    expect(new WayAim(projector({ currentStar: () => null })).at({ x: 200, y: 200 })).toBeNull();
  });
});
