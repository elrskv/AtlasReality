import { describe, expect, it } from 'vitest';
import type { ConstellationInfo } from '../core/model';
import { emergenceOf, freshThreads } from './revealEngine';
import { revealTimeline } from './revealTimeline';

const route = (questionId: number, steps: number[]): ConstellationInfo => ({
  questionId,
  question: 'q',
  steps,
});

describe('freshThreads', () => {
  it('is every step of a route when there is no other constellation', () => {
    expect(freshThreads([route(1, [10, 11, 12])], 1)).toEqual([
      [10, 11],
      [11, 12],
    ]);
  });

  it('leaves out a pair another constellation has, in either direction', () => {
    const sky = [route(1, [10, 11, 12, 13]), route(2, [12, 11]), route(3, [13, 99])];
    expect(freshThreads(sky, 1)).toEqual([
      [10, 11],
      [12, 13],
    ]);
  });

  it('keeps a pair between two stars of old constellations that no constellation joined before', () => {
    const sky = [route(1, [20, 21]), route(2, [30, 20]), route(3, [30, 21, 40])];
    expect(freshThreads(sky, 3)).toEqual([
      [30, 21],
      [21, 40],
    ]);
    expect(freshThreads(sky, 2)).toEqual([[30, 20]]);
  });

  it('counts a pair once, and never joins a star to itself', () => {
    expect(freshThreads([route(1, [10, 11, 10, 11, 11])], 1)).toEqual([[10, 11]]);
  });

  it('keeps a thread walked twice as its first walk, in order and at its first step', () => {
    const steps = [10, 11, 12, 11, 10];
    const fresh = freshThreads([route(1, steps)], 1);
    expect(fresh).toEqual([
      [10, 11],
      [11, 12],
    ]);
    const { edges } = emergenceOf({ steps, hidden: [], fresh }, revealTimeline(5));
    expect(edges).toEqual([
      { from: 10, to: 11, at: 1.5 },
      { from: 11, to: 12, at: 2 },
    ]);
  });

  it('is empty for a constellation the sky lacks', () => {
    expect(freshThreads([route(1, [10, 11])], 5)).toEqual([]);
  });
});

describe('emergenceOf', () => {
  const timeline = revealTimeline(4);

  it('brings the hidden stars out when the front reaches them, in seconds from the start', () => {
    const steps = [10, 11, 12, 13];
    const { stars } = emergenceOf({ steps, hidden: [10, 11, 12, 13], fresh: [] }, timeline);
    expect(stars.map((star) => star.id)).toEqual([10, 11, 12, 13]);
    expect(stars.map((star) => star.at)).toEqual([1, 1.5, 2, 2.5]);
  });

  it('gives no moment to a star that is not hidden (visited, of an older constellation, the current one)', () => {
    const { stars } = emergenceOf({ steps: [10, 11, 12], hidden: [11], fresh: [] }, revealTimeline(3));
    expect(stars).toEqual([{ id: 11, at: 1.5 }]);
  });

  it('brings a fresh thread out with the star of its step, even when both its ends are shown already', () => {
    const emergence = emergenceOf(
      {
        steps: [10, 11, 12],
        hidden: [],
        fresh: [
          [10, 11],
          [11, 12],
        ],
      },
      revealTimeline(3),
    );
    expect(emergence.stars).toEqual([]);
    expect(emergence.edges).toEqual([
      { from: 10, to: 11, at: 1.5 },
      { from: 11, to: 12, at: 2 },
    ]);
  });

  it('leaves out the threads that were on the sky before', () => {
    const emergence = emergenceOf({ steps: [10, 11, 12], hidden: [], fresh: [[11, 12]] }, revealTimeline(3));
    expect(emergence.edges).toEqual([{ from: 11, to: 12, at: 2 }]);
  });

  it('puts a star that comes twice on the route at its first step', () => {
    const { stars } = emergenceOf({ steps: [10, 11, 10], hidden: [10, 11], fresh: [] }, revealTimeline(3));
    expect(stars).toEqual([
      { id: 10, at: 1 },
      { id: 11, at: 1.5 },
    ]);
  });

  it('follows the times of the timeline: reduced motion, and the slow debug time', () => {
    const steps = [10, 11];
    const reduced = emergenceOf({ steps, hidden: steps, fresh: [] }, revealTimeline(2, { reduced: true }));
    expect(reduced.stars.at(-1)?.at).toBeLessThanOrEqual(0.5);
    const slow = emergenceOf({ steps, hidden: steps, fresh: [] }, revealTimeline(2, { slow: true }));
    expect(slow.stars.map((star) => star.at)).toEqual([1, 11]);
  });
});
