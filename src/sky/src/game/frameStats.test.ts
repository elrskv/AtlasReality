import { describe, expect, it } from 'vitest';
import { FrameMeter, type FrameCost } from './frameStats';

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
    let finish: (cost: FrameCost | null) => void = () => undefined;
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
    finish({ frameMs: 7.5, relitMs: 9.1, precision: 'exact' });
    await first;
    expect(calls).toBe(1);
    expect(meter.measurement.value).toEqual({ state: 'done', frameMs: 7.5, relitMs: 9.1, rough: false });
  });

  it('marks a cost waited for by a WebGL fence as rough (T51)', async () => {
    const meter = new FrameMeter();
    meter.attach(() => Promise.resolve({ frameMs: 12, relitMs: null, precision: 'rough' }));
    await meter.measure();
    expect(meter.measurement.value).toEqual({ state: 'done', frameMs: 12, relitMs: null, rough: true });
  });

  it('ends a failed measurement with no number, ready to measure again', async () => {
    const meter = new FrameMeter();
    meter.attach(() => Promise.reject(new Error('device lost')));
    await expect(meter.measure()).rejects.toThrow('device lost');
    expect(meter.measurement.value).toEqual({
      state: 'done',
      frameMs: null,
      relitMs: null,
      rough: false,
    });
  });
});

describe('FrameMeter quiet run', () => {
  it('notes the first frame once', () => {
    const meter = new FrameMeter();
    meter.frame(812);
    meter.frame(830);
    expect(meter.firstFrame.value).toBe(812);
  });

  it('counts down, starts over on input and ends with the percentiles', () => {
    const meter = new FrameMeter();
    meter.startSteady();
    meter.frame(0);
    meter.frame(16);
    expect(meter.steady.value).toEqual({ state: 'running', secondsLeft: 15 });
    meter.frame(2_000);
    expect(meter.steady.value).toEqual({ state: 'running', secondsLeft: 13 });
    meter.interrupt();
    expect(meter.steady.value).toEqual({ state: 'running', secondsLeft: 15 });
    meter.frame(3_000);
    meter.frame(3_016);
    meter.frame(18_100);
    expect(meter.steady.value).toEqual({
      state: 'done',
      result: { frames: 2, medianMs: 16, p90Ms: 15_084, p99Ms: 15_084 },
    });
    meter.interrupt();
    expect(meter.steady.value.state).toBe('done');
  });
});

describe('FrameMeter light and drawn', () => {
  it('reads what is drawn and passes the light switch on', () => {
    const meter = new FrameMeter();
    const lights: boolean[] = [];
    const drawn = { stars: 3, rayMarchSteps: 72, nebulaVoxels: 192, lightVoxels: null };
    meter.attach(() => Promise.resolve(null), {
      drawn: () => drawn,
      setLight: (on) => lights.push(on),
    });
    expect(meter.drawn.value).toEqual(drawn);
    meter.toggleLight();
    meter.toggleLight();
    expect(lights).toEqual([false, true]);
    expect(meter.light.value).toBe(true);
  });
});
