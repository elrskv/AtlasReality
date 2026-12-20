import { describe, expect, it } from 'vitest';
import { SteadyRun } from './steadyRun';

/** Feed frames at the given intervals, starting at 1000 ms; returns the last result. */
function feed(run: SteadyRun, intervals: readonly number[]): ReturnType<SteadyRun['frame']> {
  let at = 1_000;
  let result = run.frame(at);
  for (const interval of intervals) {
    at += interval;
    result = run.frame(at) ?? result;
  }
  return result;
}

describe('SteadyRun', () => {
  it('counts nothing before it is started', () => {
    expect(new SteadyRun(100).frame(0)).toBeNull();
  });

  it('takes the percentiles of a known list of intervals', () => {
    const run = new SteadyRun(550);
    run.start();
    // Ten intervals 1..10 ms: the last frame lands past 550 ms only through the final long one.
    const result = feed(run, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 600]);
    expect(result).toEqual({ frames: 11, medianMs: 6, p90Ms: 10, p99Ms: 600 });
  });

  it('ends the run once, and goes quiet', () => {
    const run = new SteadyRun(50);
    run.start();
    expect(feed(run, [20, 20, 20])).not.toBeNull();
    expect(run.running).toBe(false);
    expect(run.frame(5_000)).toBeNull();
  });

  it('starts over when the author touches anything', () => {
    const run = new SteadyRun(100);
    run.start();
    feed(run, [40, 40]);
    run.restart();
    expect(run.running).toBe(true);
    // 80 ms of the old run would have ended it in 20 ms more; the restart needs the whole length again.
    expect(feed(run, [40, 40])).toBeNull();
  });

  it('can be cancelled', () => {
    const run = new SteadyRun(100);
    run.start();
    run.cancel();
    expect(run.running).toBe(false);
    expect(feed(run, [60, 60])).toBeNull();
  });

  it('counts the seconds left', () => {
    const run = new SteadyRun(15_000);
    run.start();
    expect(run.secondsLeft(0)).toBe(15);
    run.frame(100);
    expect(run.secondsLeft(100)).toBe(15);
    expect(run.secondsLeft(5_200)).toBe(10);
    expect(run.secondsLeft(20_000)).toBe(0);
  });

  it('keeps the newest intervals when the ring is full', () => {
    const run = new SteadyRun(60, 4);
    run.start();
    const result = feed(run, [1, 1, 1, 1, 1, 100]);
    expect(result?.frames).toBe(4);
    expect(result?.p99Ms).toBe(100);
  });
});
