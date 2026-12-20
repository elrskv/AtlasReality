import { describe, expect, it } from 'vitest';
import {
  AnswerFog,
  FOG_MAX_DENSITY,
  FOG_PART_DENSITY,
  FOG_PARTS,
  FOG_RADIUS,
  FOG_SOFT_EDGE,
  falloff,
  paceFor,
} from './answerFog';
import { frontAt, revealTimeline } from './revealTimeline';
import type { Vec3 } from '../core/vec';

const ROUTE: readonly Vec3[] = [
  [0, 0, 0],
  [400, 0, 0],
  [400, 400, 0],
  [0, 400, 0],
];

function centreOf(fog: AnswerFog, part: number): Vec3 {
  const c = fog.view.centres;
  return [c[part * 3] ?? NaN, c[part * 3 + 1] ?? NaN, c[part * 3 + 2] ?? NaN];
}

function density(fog: AnswerFog): number {
  return Array.from(fog.view.densities).reduce((a, b) => a + b, 0);
}

function levelAll(fog: AnswerFog, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.05) fog.advance(0.05);
}

describe('falloff', () => {
  it('is full inside, soft over the outer third, zero at the edge', () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(1 - FOG_SOFT_EDGE)).toBe(1);
    expect(falloff(1)).toBe(0);
    expect(falloff(1.5)).toBe(0);
    const mid = falloff(1 - FOG_SOFT_EDGE / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(falloff(0.9)).toBeLessThan(falloff(0.8));
  });
});

describe('AnswerFog waiting', () => {
  it('is nothing before it is asked for', () => {
    const fog = new AnswerFog();
    expect(fog.state).toBe('none');
    expect(fog.shown).toBe(false);
    fog.advance(1);
    expect(fog.shown).toBe(false);
  });

  it('stands around the point, thin at the centre and gone beyond the radius', () => {
    const fog = new AnswerFog();
    fog.standAt([10, 20, 30]);
    expect(fog.state).toBe('waiting');
    levelAll(fog, 1.5);
    expect(fog.shown).toBe(true);
    const centre = fog.densityAt(10, 20, 30);
    expect(centre).toBeGreaterThan(0.05);
    expect(centre).toBeLessThanOrEqual(FOG_MAX_DENSITY);
    expect(fog.densityAt(10 + FOG_RADIUS * 1.05, 20, 30)).toBe(0);
    expect(fog.densityAt(10, 20 + FOG_RADIUS * 1.05, 30)).toBe(0);
    // the outer third is softer than the middle
    expect(fog.densityAt(10 + FOG_RADIUS * 0.9, 20, 30)).toBeLessThan(centre);
  });

  it('never goes above the maximum, whatever the overlap', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    for (let x = -250; x <= 250; x += 25) {
      for (let z = -250; z <= 250; z += 25) {
        expect(fog.densityAt(x, 0, z)).toBeLessThanOrEqual(FOG_MAX_DENSITY);
      }
    }
  });

  it('comes up evenly in a second', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    fog.advance(0.5);
    const half = density(fog);
    fog.advance(0.5);
    expect(density(fog)).toBeCloseTo(half * 2, 5);
    fog.advance(5);
    expect(density(fog)).toBeCloseTo(half * 2, 5);
  });
});

describe('AnswerFog flowing', () => {
  it('flows to the route in a second without a jump', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 1.5);
    const before = centreOf(fog, 3);
    fog.flowTo(ROUTE);
    expect(fog.state).toBe('revealing');
    expect(centreOf(fog, 3)).toEqual(before);
    fog.advance(0.1);
    const step1 = centreOf(fog, 3);
    fog.advance(0.1);
    const step2 = centreOf(fog, 3);
    const jump = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    expect(jump(before, step1)).toBeLessThan(150);
    expect(jump(step1, step2)).toBeLessThan(150);
    levelAll(fog, 1);
    const end = centreOf(fog, 3);
    // equal shares of the length 1200: part 3 stands at (3.5 / 8) * 1200 = 525, 125 along the second leg
    expect(end[0]).toBeCloseTo(400, 3);
    expect(end[1]).toBeCloseTo(125, 3);
  });

  it('puts the first and the last part on the first and the last leg', () => {
    const fog = new AnswerFog();
    fog.flowTo(ROUTE);
    fog.advance(2);
    const first = centreOf(fog, 0);
    const last = centreOf(fog, FOG_PARTS - 1);
    expect(first[1]).toBeCloseTo(0, 3);
    expect(first[0]).toBeCloseTo((0.5 / 8) * 1200, 3);
    expect(last[1]).toBeCloseTo(400, 3);
    expect(last[0]).toBeCloseTo(75, 3);
  });

  it('takes a single star as a point', () => {
    const fog = new AnswerFog();
    fog.flowTo([[5, 6, 7]]);
    fog.advance(1);
    expect(centreOf(fog, 4)).toEqual([5, 6, 7]);
  });

  it('does nothing for an empty route', () => {
    const fog = new AnswerFog();
    fog.flowTo([]);
    expect(fog.state).toBe('none');
  });
});

describe('AnswerFog revealing', () => {
  it('opens a part when the front has passed its place, and never closes it', () => {
    const fog = new AnswerFog();
    fog.flowTo(ROUTE);
    levelAll(fog, 2);
    const full = density(fog);
    expect(full).toBeGreaterThan(0);
    // part 0 stands 75 along the first leg of 400: 0.1875 of a star; its star is passed at 0.6875
    fog.part(0.3);
    levelAll(fog, 1);
    expect(fog.view.densities[0]).toBeCloseTo(FOG_PART_DENSITY, 6);
    expect(density(fog)).toBeCloseTo(full, 6);
    fog.part(0.69);
    levelAll(fog, 1);
    expect(fog.view.densities[0]).toBe(0);
    expect(fog.view.densities[1]).toBeGreaterThan(0);
    fog.part(0.1);
    levelAll(fog, 1);
    expect(fog.view.densities[0]).toBe(0);
    expect(fog.view.densities[FOG_PARTS - 1]).toBeGreaterThan(0);
  });

  it('is done when the front reached the end and the parts have cleared', () => {
    const fog = new AnswerFog();
    fog.flowTo(ROUTE);
    levelAll(fog, 2);
    fog.part(ROUTE.length);
    expect(fog.state).toBe('revealing');
    levelAll(fog, 1);
    expect(fog.state).toBe('done');
    expect(fog.shown).toBe(false);
  });

  it('clears a part in half a second', () => {
    const fog = new AnswerFog();
    fog.flowTo(ROUTE);
    levelAll(fog, 2);
    fog.part(10);
    fog.advance(0.25);
    expect(fog.view.densities[0]).toBeCloseTo(0.5 * FOG_PART_DENSITY, 6);
    fog.advance(0.25);
    expect(density(fog)).toBe(0);
  });

  it('ignores the front while it is not revealing', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    const before = density(fog);
    fog.part(100);
    levelAll(fog, 1);
    expect(density(fog)).toBeCloseTo(before, 6);
  });
});

describe('AnswerFog dispersing', () => {
  it('goes out in a second and is none after', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    fog.disperse();
    fog.advance(0.5);
    expect(fog.shown).toBe(true);
    expect(fog.state).toBe('waiting');
    fog.advance(0.5);
    expect(fog.shown).toBe(false);
    expect(fog.state).toBe('none');
    expect(density(fog)).toBe(0);
  });

  it('may be asked for again afterwards', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    fog.disperse();
    levelAll(fog, 2);
    fog.standAt([100, 0, 0]);
    levelAll(fog, 2);
    expect(fog.state).toBe('waiting');
    expect(fog.densityAt(100, 0, 0)).toBeGreaterThan(0);
  });
});

describe('AnswerFog memory', () => {
  it('keeps the same arrays through every phase', () => {
    const fog = new AnswerFog();
    const view = fog.view;
    const arrays = [view.centres, view.radii, view.densities];
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    fog.flowTo(ROUTE);
    levelAll(fog, 1);
    fog.part(2);
    levelAll(fog, 1);
    fog.disperse();
    levelAll(fog, 2);
    expect(fog.view).toBe(view);
    expect([fog.view.centres, fog.view.radii, fog.view.densities]).toEqual(arrays);
    expect(fog.view.centres).toBe(arrays[0]);
    expect(fog.view.radii).toBe(arrays[1]);
    expect(fog.view.densities).toBe(arrays[2]);
    expect(fog.view.centres.length).toBe(FOG_PARTS * 3);
  });

  it('is gone by the end of a reduced-motion reveal (0.5 s in all)', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    const timeline = revealTimeline(ROUTE.length, { reduced: true });
    fog.flowTo(ROUTE, paceFor(timeline.gatherSeconds, timeline.stepSeconds));
    const tick = 0.01;
    for (let t = tick; t <= timeline.totalSeconds + 1e-9; t += tick) {
      fog.part(frontAt(timeline, t));
      fog.advance(tick);
    }
    expect(density(fog)).toBe(0);
    expect(fog.state).toBe('done');
  });

  it('ends at once on finish (a skip)', () => {
    const fog = new AnswerFog();
    fog.standAt([0, 0, 0]);
    levelAll(fog, 2);
    fog.flowTo(ROUTE);
    fog.advance(0.1);
    fog.finish();
    expect(density(fog)).toBe(0);
    expect(fog.shown).toBe(false);
    expect(fog.state).toBe('done');
  });
});
