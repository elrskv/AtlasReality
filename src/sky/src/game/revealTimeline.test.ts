import { describe, expect, it } from 'vitest';
import { frontAt, revealTimeline } from './revealTimeline';

describe('revealTimeline', () => {
  it('six stars take 3 s of spread, 0.5 s each', () => {
    const t = revealTimeline(6);
    expect(t.gatherSeconds).toBe(1);
    expect(t.spreadSeconds).toBeCloseTo(3, 9);
    expect(t.stepSeconds).toBeCloseTo(0.5, 9);
    expect(t.approachSeconds).toBe(1);
    expect(t.totalSeconds).toBeCloseTo(5, 9);
  });

  it('eight stars take exactly 4 s', () => {
    const t = revealTimeline(8);
    expect(t.spreadSeconds).toBeCloseTo(4, 9);
    expect(t.stepSeconds).toBeCloseTo(0.5, 9);
  });

  it('twelve stars take 4 s with equal shorter steps', () => {
    const t = revealTimeline(12);
    expect(t.spreadSeconds).toBeCloseTo(4, 9);
    expect(t.stepSeconds).toBeCloseTo(1 / 3, 9);
  });

  it('one star takes half a second', () => {
    const t = revealTimeline(1);
    expect(t.spreadSeconds).toBeCloseTo(0.5, 9);
    expect(frontAt(t, 1.25)).toBeCloseTo(0.5, 9);
    expect(frontAt(t, 9)).toBe(1);
  });

  it('a route with no star has no spread', () => {
    const t = revealTimeline(0);
    expect(t.spreadSeconds).toBe(0);
    expect(frontAt(t, 0.5)).toBe(0);
    expect(frontAt(t, 1)).toBe(0);
  });

  it('slow takes 20 s of spread, whatever the length', () => {
    expect(revealTimeline(6, { slow: true }).spreadSeconds).toBe(20);
    expect(revealTimeline(12, { slow: true }).spreadSeconds).toBe(20);
    expect(revealTimeline(12, { slow: true }).stepSeconds).toBeCloseTo(20 / 12, 9);
  });

  it('reduced motion takes 0.5 s in all, camera included', () => {
    const t = revealTimeline(6, { reduced: true });
    expect(t.totalSeconds).toBeCloseTo(0.5, 9);
    expect(t.gatherSeconds + t.spreadSeconds + t.approachSeconds).toBeCloseTo(0.5, 9);
    expect(revealTimeline(12, { reduced: true }).totalSeconds).toBeCloseTo(0.5, 9);
  });

  it('slow wins over reduced motion', () => {
    const t = revealTimeline(6, { slow: true, reduced: true });
    expect(t.spreadSeconds).toBe(20);
    expect(t).toEqual(revealTimeline(6, { slow: true }));
  });

  it('a negative or fractional count is made whole', () => {
    expect(revealTimeline(-3).steps).toBe(0);
    expect(revealTimeline(2.9).steps).toBe(2);
  });
});

describe('frontAt', () => {
  it('stays at 0 through the gather and ends at the number of stars', () => {
    const t = revealTimeline(6);
    expect(frontAt(t, 0)).toBe(0);
    expect(frontAt(t, 1)).toBe(0);
    expect(frontAt(t, 1.5)).toBeCloseTo(1, 9);
    expect(frontAt(t, 4)).toBe(6);
    expect(frontAt(t, 100)).toBe(6);
  });

  it('is monotonic for every kind of timeline', () => {
    const options = [{}, { slow: true }, { reduced: true }, { slow: true, reduced: true }];
    for (const option of options) {
      for (const steps of [0, 1, 5, 8, 12]) {
        const t = revealTimeline(steps, option);
        let last = 0;
        for (let s = -1; s <= t.totalSeconds + 1; s += 0.05) {
          const f = frontAt(t, s);
          expect(f).toBeGreaterThanOrEqual(last);
          last = f;
        }
        expect(last).toBe(steps);
      }
    }
  });

  it('under slow the front reaches the end at 21 s', () => {
    const t = revealTimeline(6, { slow: true });
    expect(frontAt(t, 11)).toBeCloseTo(3, 9);
    expect(frontAt(t, 21)).toBeCloseTo(6, 9);
  });
});
