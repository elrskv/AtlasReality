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

  it('measures recompute frames apart, with the recompute switched on only for them', async () => {
    const relit: boolean[] = [];
    let drawnWhileOn = 0;
    let on = false;
    const cost = await frameCost(
      4,
      () => {
        if (on) drawnWhileOn += 1;
      },
      done,
      (value) => {
        on = value;
        relit.push(value);
      },
    );
    expect(relit).toEqual([true, false]);
    expect(drawnWhileOn).toBeGreaterThan(0);
    expect(cost?.relitMs).not.toBeNull();
  });

  it('has no recompute frames where no light volume is drawn, and nothing where it cannot wait', async () => {
    expect((await frameCost(3, () => undefined, done, null))?.relitMs).toBeNull();
    expect(
      await frameCost(
        3,
        () => undefined,
        () => Promise.resolve(false),
        null,
      ),
    ).toBeNull();
  });
});
