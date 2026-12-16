import { describe, expect, it } from 'vitest';
import {
  BURST_SECONDS,
  CardLoaders,
  DEFAULT_P50_SECONDS,
  EARLY_CLOSE_SECONDS,
  ERROR_FADE_SECONDS,
  FLASH_DECAY,
  LoaderPose,
  RING_FROM_RADIUS,
  RING_INTO_STAR_SECONDS,
  RING_TO_RADIUS,
  poseAt,
  strainCore,
  type LoaderTimeline,
} from './loaderPose';

const near = (value: number, expected: number): void => {
  expect(value).toBeCloseTo(expected, 6);
};

const P50 = 10;
const running = (): LoaderTimeline => ({ pressedAt: 1000, p50Seconds: P50, outcome: 'none', outcomeAt: 0 });
const at = (t: LoaderTimeline, seconds: number): LoaderPose => {
  const pose = new LoaderPose();
  poseAt(t, t.pressedAt + seconds * 1000, pose);
  return pose;
};

describe('poseAt: the ring on the median', () => {
  it('starts open at three radii', () => {
    const pose = at(running(), 0);
    near(pose.arc, 0);
    near(pose.radius, RING_FROM_RADIUS);
    near(pose.ringAlpha, 1);
    expect(pose.burst).toBe(-1);
    expect(pose.done).toBe(false);
  });

  it('walks evenly: 25 % of the median is 25/90 of the 95 %, 50 % likewise, 90 % is 95 %', () => {
    const t = running();
    near(at(t, 2.5).arc, (0.95 * 25) / 90);
    near(at(t, 5).arc, (0.95 * 50) / 90);
    near(at(t, 9).arc, 0.95);
  });

  it('gives the last 5 % in the last 10 % and closes at the median', () => {
    const t = running();
    near(at(t, 9.5).arc, 0.975);
    near(at(t, 10).arc, 1);
    near(at(t, 10).radius, RING_TO_RADIUS);
  });

  it('keeps the radius and the arc on one progress', () => {
    const t = running();
    for (const s of [1, 4, 7, 9.2, 9.8]) {
      const pose = at(t, s);
      near(pose.radius, RING_FROM_RADIUS + (RING_TO_RADIUS - RING_FROM_RADIUS) * pose.arc);
    }
  });

  it('is the page clock: a press far in the past stands where the clock says', () => {
    const t = running();
    const pose = new LoaderPose();
    poseAt(t, t.pressedAt + 5000, pose);
    near(pose.arc, (0.95 * 50) / 90);
  });

  it('uses the default median when the service gave none', () => {
    const t = { ...running(), p50Seconds: 0 };
    near(at(t, DEFAULT_P50_SECONDS * 0.9).arc, 0.95);
  });
});

describe('poseAt: strain', () => {
  it('goes into the star in a quarter of a second and strains up', () => {
    const t = running();
    const mid = at(t, P50 + RING_INTO_STAR_SECONDS / 2);
    near(mid.ringAlpha, 0.5);
    near(mid.strain, 0.5);
    const full = at(t, P50 + RING_INTO_STAR_SECONDS);
    near(full.ringAlpha, 0);
    near(full.strain, 1);
    near(full.arc, 1);
  });

  it('pulses from the closing and the core goes from +20 % to +40 % by the sixth second', () => {
    const t = running();
    near(at(t, P50 + 3).strainTime, 3);
    near(strainCore(0), 0.2);
    near(strainCore(3), 0.3);
    near(strainCore(6), 0.4);
    near(strainCore(30), 0.4);
    near(strainCore(at(t, P50 + 6).strainTime), 0.4);
  });

  it('has no strain before the ring closes', () => {
    near(at(running(), 5).strain, 0);
  });
});

describe('poseAt: the answer', () => {
  it('after the median bursts at once for 0.4 s, then the flash decays', () => {
    const t: LoaderTimeline = { ...running(), outcome: 'ready', outcomeAt: 1000 + 14000 };
    near(at(t, 13.9).strain, 1);
    expect(at(t, 13.9).burst).toBe(-1);
    near(at(t, 14).burst, 0);
    near(at(t, 14.2).burst, 0.5);
    near(at(t, 14.2).strain, 0);
    expect(at(t, 14 + BURST_SECONDS).burst).toBe(-1);
    near(at(t, 14 + BURST_SECONDS).flash, 1);
    near(at(t, 14.4 + 0.1).flash, Math.exp(-FLASH_DECAY * 0.1));
    expect(at(t, 14.4 + 0.1).done).toBe(false);
    expect(at(t, 14.4 + 1).done).toBe(true);
  });

  it('before the median closes the rest in 0.3 s, then bursts', () => {
    const t: LoaderTimeline = { ...running(), outcome: 'ready', outcomeAt: 1000 + 5000 };
    const from = (0.95 * 50) / 90;
    near(at(t, 5).arc, from);
    near(at(t, 5 + EARLY_CLOSE_SECONDS / 2).arc, from + (1 - from) / 2);
    near(at(t, 5 + EARLY_CLOSE_SECONDS).arc, 1);
    near(at(t, 5 + EARLY_CLOSE_SECONDS).radius, RING_TO_RADIUS);
    expect(at(t, 5 + EARLY_CLOSE_SECONDS - 0.01).burst).toBe(-1);
    near(at(t, 5 + EARLY_CLOSE_SECONDS).burst, 0);
    near(at(t, 5 + EARLY_CLOSE_SECONDS + 0.1).burst, 0.25);
    near(at(t, 5.2).strain, 0);
  });
});

describe('poseAt: an error', () => {
  it('freezes the ring where it was and fades it with the strain over 0.4 s', () => {
    const t: LoaderTimeline = { ...running(), outcome: 'failed', outcomeAt: 1000 + 12000 };
    near(at(t, 12).strain, 1);
    near(at(t, 12).ringAlpha, 0);
    near(at(t, 12 + ERROR_FADE_SECONDS / 2).strain, 0.5);
    near(at(t, 12 + ERROR_FADE_SECONDS).strain, 0);
    expect(at(t, 12.39).done).toBe(false);
    expect(at(t, 12.4).done).toBe(true);
  });

  it('fades a ring still on its way from where it stood', () => {
    const t: LoaderTimeline = { ...running(), outcome: 'failed', outcomeAt: 1000 + 5000 };
    const arc = (0.95 * 50) / 90;
    near(at(t, 5.2).arc, arc);
    near(at(t, 5.2).ringAlpha, 0.5);
    near(at(t, 8).arc, arc);
    near(at(t, 5.4).ringAlpha, 0);
    expect(at(t, 5.2).burst).toBe(-1);
  });
});

describe('poseAt: no allocation', () => {
  it('writes into the same struct and adds nothing to it', () => {
    const t = running();
    const pose = new LoaderPose();
    for (let i = 0; i < 1000; i += 1) {
      poseAt(t, 1000 + i * 16, pose);
    }
    expect(Object.keys(pose).sort()).toEqual(
      ['arc', 'burst', 'done', 'flash', 'radius', 'ringAlpha', 'strain', 'strainTime'].sort(),
    );
    expect(pose.arc).toBeGreaterThan(0);
  });
});

describe('CardLoaders', () => {
  it('keeps two writings apart', () => {
    const loaders = new CardLoaders();
    loaders.begin(1, 0, 10);
    loaders.begin(2, 5000, 20);
    loaders.ready(2, 6000);
    expect(loaders.count).toBe(2);
    expect(loaders.idAt(0)).toBe(1);
    expect(loaders.idAt(1)).toBe(2);
    const a = new LoaderPose();
    const b = new LoaderPose();
    loaders.poseOf(0, 9000, a);
    loaders.poseOf(1, 6300, b);
    near(a.arc, 0.95);
    near(b.arc, 1);
    near(b.burst, 0);
  });

  it('replaces a writing begun again', () => {
    const loaders = new CardLoaders();
    loaders.begin(1, 0, 10);
    loaders.failed(1, 3000);
    loaders.begin(1, 100000, 10);
    expect(loaders.count).toBe(1);
    const pose = new LoaderPose();
    loaders.poseOf(0, 100000, pose);
    near(pose.arc, 0);
    expect(pose.done).toBe(false);
  });

  it('ignores an answer for a writing it does not know and a second answer', () => {
    const loaders = new CardLoaders();
    loaders.ready(9, 10);
    expect(loaders.count).toBe(0);
    loaders.begin(1, 0, 10);
    loaders.ready(1, 4000);
    loaders.failed(1, 4100);
    const pose = new LoaderPose();
    loaders.poseOf(0, 4300, pose);
    near(pose.burst, 0);
  });

  it('prunes the finished ones and keeps the rest in order', () => {
    const loaders = new CardLoaders();
    loaders.begin(1, 0, 10);
    loaders.begin(2, 0, 10);
    loaders.begin(3, 0, 10);
    loaders.ready(1, 12000);
    loaders.failed(3, 2000);
    loaders.prune(12500);
    expect(loaders.count).toBe(2);
    loaders.prune(20000);
    expect(loaders.count).toBe(1);
    expect(loaders.idAt(0)).toBe(2);
  });
});
