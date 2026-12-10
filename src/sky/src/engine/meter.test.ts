import { describe, expect, it } from 'vitest';
import { frameCost, medianFrameMs } from './meter';

describe('medianFrameMs', () => {
  it('draws each frame and waits for it', async () => {
    const log: string[] = [];
    const median = await medianFrameMs(
      3,
      () => log.push('draw'),
      () => {
        log.push('wait');
        return Promise.resolve(true);
      },
    );
    expect(log).toEqual(['draw', 'wait', 'draw', 'wait', 'draw', 'wait']);
    expect(median).not.toBeNull();
  });

  it('gives nothing where the video card cannot be waited for', async () => {
    expect(
      await medianFrameMs(
        3,
        () => undefined,
        () => Promise.resolve(false),
      ),
    ).toBeNull();
  });
});

describe('frameCost', () => {
  const done = (): Promise<boolean> => Promise.resolve(true);
  const nothing = (): void => undefined;
  /** A light volume, on at first, that goes off after `offAfter` frames drawn with the recompute forced. */
  const light = (offAfter = Infinity) => {
    const log: boolean[] = [];
    let forced = false;
    let lit = true;
    let drawnForced = 0;
    return {
      log,
      relight: {
        force: (on: boolean) => {
          forced = on;
          log.push(on);
        },
        active: () => lit,
      },
      draw: () => {
        if (!forced) return;
        drawnForced += 1;
        if (drawnForced >= offAfter) lit = false;
      },
      drawnForced: () => drawnForced,
    };
  };

  it('measures recompute frames apart, with the recompute forced only for them', async () => {
    const volume = light();
    const cost = await frameCost(4, volume.draw, done, volume.relight);
    expect(volume.log).toEqual([true, false]);
    expect(volume.drawnForced()).toBeGreaterThan(0);
    expect(cost?.relitMs).not.toBeNull();
  });

  it('gives no recompute frames when the light goes off during them', async () => {
    const volume = light(2);
    const cost = await frameCost(4, volume.draw, done, volume.relight);
    expect(volume.log).toEqual([true, false]);
    expect(cost?.frameMs).not.toBeNull();
    expect(cost?.relitMs).toBeNull();
  });

  it('gives no recompute frames when the light is switched on during the ordinary frames', async () => {
    let lit = false;
    let drawn = 0;
    const relight = { force: () => undefined, active: () => lit };
    const draw = (): void => {
      drawn += 1;
      if (drawn === 2) lit = true;
    };
    const cost = await frameCost(4, draw, done, relight);
    expect(cost?.relitMs).toBeNull();
  });

  it('has no recompute frames without a light volume, and nothing where it cannot wait', async () => {
    expect((await frameCost(3, nothing, done, null))?.relitMs).toBeNull();
    expect(await frameCost(3, nothing, () => Promise.resolve(false), null)).toBeNull();
  });
});
