import { describe, expect, it } from 'vitest';
import { TIER_LOOK } from '../core/look';
import { volumeOnCpu } from './nebulaVolume';

describe('the simple tier', () => {
  it('draws no light of the star on the gas', () => {
    expect(TIER_LOOK.simple.gasLight).toBe(false);
    expect(TIER_LOOK.simple.lightVoxels).toBe(0);
    expect(TIER_LOOK.full.gasLight).toBe(true);
  });

  it('fills a volume with gas, neither empty nor solid (T50: it was almost empty)', () => {
    const size = TIER_LOOK.simple.nebulaVoxels;
    const texture = volumeOnCpu(size);
    const image: unknown = texture.image;
    if (!(image instanceof Object && 'data' in image && image.data instanceof Uint8Array)) {
      throw new Error('the volume holds no bytes');
    }
    const data = image.data;
    let gas = 0;
    let dense = 0;
    for (let i = 0; i < data.length; i += 4) {
      const density = (data[i] ?? 0) / 255;
      if (density > 0.05) gas++;
      if (density > 0.9) dense++;
    }
    const voxels = size * size * size;
    expect(gas / voxels).toBeGreaterThan(0.015);
    expect(gas / voxels).toBeLessThan(0.3);
    expect(dense / voxels).toBeLessThan(0.1);
    // The whole 64³ volume on the processor: under 1 s alone, several times that with coverage
    // (`npm run test`), where 5 s was not enough.
  }, 30_000);
});
