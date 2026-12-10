import { describe, expect, it } from 'vitest';
import { medianFrameMs } from './meter';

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
