import { describe, expect, it } from 'vitest';
import {
  CardLoaders,
  ERROR_FADE_SECONDS,
  LoaderPose,
  RING_FROM_RADIUS,
  RING_INTO_STAR_SECONDS,
  poseAt,
  type LoaderTimeline,
} from './loaderPose';

const near = (value: number, expected: number): void => {
  expect(value).toBeCloseTo(expected, 6);
};

// The wait for links: the strain at once, no ring, no burst (spec F002 1.2, plan 14a).
const seeking = (): LoaderTimeline => ({ pressedAt: 1000, p50Seconds: null, outcome: 'none', outcomeAt: 0 });
const at = (t: LoaderTimeline, seconds: number): LoaderPose => {
  const pose = new LoaderPose();
  poseAt(t, t.pressedAt + seconds * 1000, pose);
  return pose;
};

describe('poseAt: the wait for links', () => {
  it('ramps the strain in over a quarter of a second, as a writing does', () => {
    near(at(seeking(), 0).strain, 0);
    near(at(seeking(), RING_INTO_STAR_SECONDS / 2).strain, 0.5);
    near(at(seeking(), RING_INTO_STAR_SECONDS).strain, 1);
  });

  it('strains with no ring', () => {
    for (const s of [1, 8, 40]) {
      const pose = at(seeking(), s);
      near(pose.strain, 1);
      near(pose.arc, 0);
      near(pose.ringAlpha, 0);
      near(pose.radius, RING_FROM_RADIUS);
      expect(pose.burst).toBe(-1);
      near(pose.flash, 0);
      expect(pose.done).toBe(false);
    }
  });

  it('counts the strain time from the press, so the core grows as in a writing', () => {
    near(at(seeking(), 3).strainTime, 3);
  });

  it('ends quietly: the strain fades in 0.4 s, no burst, no flash', () => {
    const t: LoaderTimeline = { ...seeking(), outcome: 'ready', outcomeAt: 1000 + 5000 };
    near(at(t, 5).strain, 1);
    near(at(t, 5 + ERROR_FADE_SECONDS / 2).strain, 0.5);
    near(at(t, 5 + ERROR_FADE_SECONDS).strain, 0);
    for (const s of [5, 5.1, 5.3, 5.4, 6]) {
      const pose = at(t, s);
      expect(pose.burst).toBe(-1);
      near(pose.flash, 0);
      near(pose.ringAlpha, 0);
    }
    expect(at(t, 5.39).done).toBe(false);
    expect(at(t, 5.4).done).toBe(true);
  });

  it('fades the same way on an error', () => {
    const t: LoaderTimeline = { ...seeking(), outcome: 'failed', outcomeAt: 1000 + 2000 };
    near(at(t, 2.2).strain, 0.5);
    expect(at(t, 2.2).burst).toBe(-1);
    expect(at(t, 2.4).done).toBe(true);
  });
});

describe('CardLoaders: the wait for links', () => {
  it('takes a null median and prunes the quiet end', () => {
    const loaders = new CardLoaders();
    loaders.begin(1, 0, null);
    loaders.begin(2, 0, 10);
    loaders.ready(1, 3000);
    loaders.ready(2, 3000);
    const pose = new LoaderPose();
    loaders.poseOf(0, 3200, pose);
    expect(pose.burst).toBe(-1);
    near(pose.strain, 0.5);
    loaders.poseOf(1, 3300, pose);
    expect(pose.burst).toBeGreaterThanOrEqual(0);
    loaders.prune(3500);
    expect(loaders.count).toBe(1);
    expect(loaders.idAt(0)).toBe(2);
  });
});
