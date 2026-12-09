import { describe, expect, it } from 'vitest';
import { FrameMeter } from './frameStats';

describe('FrameMeter', () => {
  it('has nothing to show before the first report', () => {
    expect(new FrameMeter().stats.value).toBeNull();
  });

  it('shows the latest report', () => {
    const meter = new FrameMeter();
    meter.report({ frameMs: 16.7, costMs: 4.2 });
    meter.report({ frameMs: 16.6, costMs: 4.8 });
    expect(meter.stats.value).toEqual({ frameMs: 16.6, costMs: 4.8 });
  });
});

describe('FrameMeter.measure', () => {
  it('does nothing before the engine is attached', async () => {
    const meter = new FrameMeter();
    await meter.measure();
    expect(meter.measurement.value).toEqual({ state: 'idle' });
  });

  it('runs once at a time and keeps the result', async () => {
    const meter = new FrameMeter();
    let calls = 0;
    let finish: (ms: number | null) => void = () => undefined;
    meter.attach(
      () =>
        new Promise((resolve) => {
          calls += 1;
          finish = resolve;
        }),
    );
    const first = meter.measure();
    expect(meter.measurement.value).toEqual({ state: 'running' });
    await meter.measure();
    finish(7.5);
    await first;
    expect(calls).toBe(1);
    expect(meter.measurement.value).toEqual({ state: 'done', frameMs: 7.5 });
  });

  it('ends a failed measurement with no number, ready to measure again', async () => {
    const meter = new FrameMeter();
    meter.attach(() => Promise.reject(new Error('device lost')));
    await expect(meter.measure()).rejects.toThrow('device lost');
    expect(meter.measurement.value).toEqual({ state: 'done', frameMs: null });
  });
});
