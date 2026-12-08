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
