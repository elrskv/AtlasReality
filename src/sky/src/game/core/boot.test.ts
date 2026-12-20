import { describe, expect, it } from 'vitest';
import { Boot, SKY_RETRY_MS } from './boot';
import { fail, ok, type Result } from './result';
import { emptySky, InstantClock, stubApi } from './testing';
import type { SkySnapshot } from './model';

describe('Boot', () => {
  it('starts on the loading screen', () => {
    const boot = new Boot(stubApi(), new InstantClock());
    expect(boot.phase.value).toBe('starting');
  });

  it('is ready only when both the graphics and the sky are', async () => {
    const boot = new Boot(stubApi({ sky: () => Promise.resolve(ok(emptySky)) }), new InstantClock());
    await boot.loadSky();
    expect(boot.phase.value).toBe('starting');
    boot.graphicsReady('simple');
    expect(boot.phase.value).toBe('ready');
    expect(boot.tier.value).toBe('simple');
    expect(boot.sky.value).toBe(emptySky);
  });

  it('says the atlas does not answer and asks again every 5 seconds', async () => {
    const answers: Result<SkySnapshot>[] = [fail('offline', 'нет связи'), fail('offline', 'нет связи')];
    const clock = new InstantClock();
    const phases: string[] = [];
    const boot = new Boot(
      stubApi({
        sky: () => {
          phases.push(boot.phase.value);
          return Promise.resolve(answers.shift() ?? ok(emptySky));
        },
      }),
      clock,
    );
    boot.graphicsReady('full');
    await boot.loadSky();
    expect(phases).toEqual(['starting', 'offline', 'offline']);
    expect(clock.waits).toEqual([SKY_RETRY_MS, SKY_RETRY_MS]);
    expect(boot.phase.value).toBe('ready');
  });

  it('puts a refused or missing video card above everything', () => {
    const refused = new Boot(stubApi(), new InstantClock());
    refused.graphicsRefused();
    expect(refused.phase.value).toBe('gpu-refused');
    const missing = new Boot(stubApi(), new InstantClock());
    missing.graphicsMissing();
    expect(missing.phase.value).toBe('no-3d');
  });

  it('keeps the card lost when the start finishes after it: ready or failed does not hide «Перезагрузить»', () => {
    const ready = new Boot(stubApi(), new InstantClock());
    ready.graphicsLost();
    ready.graphicsReady('simple');
    expect(ready.phase.value).toBe('lost');
    const failed = new Boot(stubApi(), new InstantClock());
    failed.graphicsLost();
    failed.graphicsFailed();
    expect(failed.phase.value).toBe('lost');
  });

  it('says the card was lost after the sky was shown, and stops asking', async () => {
    const boot = new Boot(stubApi({ sky: () => Promise.resolve(ok(emptySky)) }), new InstantClock());
    await boot.loadSky();
    boot.graphicsReady('simple');
    expect(boot.phase.value).toBe('ready');
    boot.graphicsLost();
    expect(boot.phase.value).toBe('lost');
    let calls = 0;
    const silent = new Boot(
      stubApi({
        sky: () => {
          calls += 1;
          return Promise.resolve(fail('offline', 'нет связи'));
        },
      }),
      new InstantClock(),
    );
    silent.graphicsLost();
    await silent.loadSky();
    expect(calls).toBe(0);
  });

  it('tells an error answer from silence, shows its text and asks again', async () => {
    const answers: Result<SkySnapshot>[] = [fail('service', 'база недоступна', 'db-unavailable')];
    const phases: string[] = [];
    const boot = new Boot(
      stubApi({
        sky: () => Promise.resolve(answers.shift() ?? ok(emptySky)),
      }),
      {
        now: () => 0,
        wait: () => {
          phases.push(boot.phase.value, boot.problem.value ?? '');
          return Promise.resolve();
        },
      },
    );
    boot.graphicsReady('full');
    await boot.loadSky();
    expect(phases).toEqual(['broken', 'база недоступна']);
    expect(boot.phase.value).toBe('ready');
    expect(boot.problem.value).toBeNull();
  });

  it('ends on its own screen when the renderer fails, and stops asking', async () => {
    let calls = 0;
    const boot = new Boot(
      stubApi({
        sky: () => {
          calls += 1;
          return Promise.resolve(fail('offline', 'нет связи'));
        },
      }),
      new InstantClock(),
    );
    boot.graphicsFailed();
    await boot.loadSky();
    expect(boot.phase.value).toBe('failed');
    expect(calls).toBe(0);
  });

  it('stops asking when the browser cannot draw', async () => {
    let calls = 0;
    const clock = new InstantClock();
    const boot = new Boot(
      stubApi({
        sky: () => {
          calls += 1;
          if (calls === 2) boot.graphicsRefused();
          return Promise.resolve(fail('offline', 'нет связи'));
        },
      }),
      clock,
    );
    await boot.loadSky();
    expect(calls).toBe(2);
    expect(clock.waits).toEqual([SKY_RETRY_MS]);
    expect(boot.phase.value).toBe('gpu-refused');
  });

  it('ignores an answer that arrives after it was stopped', async () => {
    const boot = new Boot(
      stubApi({
        sky: () => {
          boot.stop();
          return Promise.resolve(ok(emptySky));
        },
      }),
      new InstantClock(),
    );
    await boot.loadSky();
    expect(boot.sky.value).toBeNull();
  });

  it('stops asking when stopped', async () => {
    const clock = new InstantClock();
    const boot = new Boot(stubApi({ sky: () => Promise.resolve(fail('offline', 'нет связи')) }), clock);
    let calls = 0;
    const original = clock.wait.bind(clock);
    clock.wait = (ms) => {
      calls += 1;
      if (calls === 3) boot.stop();
      return original(ms);
    };
    await boot.loadSky();
    expect(calls).toBe(3);
  });
});
