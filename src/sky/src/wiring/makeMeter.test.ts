import { describe, expect, it } from 'vitest';
import { layerDensities, sameLayers } from './makeMeter';

describe('layerDensities', () => {
  it('names the gas the back layer and the rest the front', () => {
    expect(
      layerDensities([
        { name: 'stars', ratio: 1, width: 800, height: 600 },
        { name: 'gas', ratio: 0.5, width: 400, height: 300 },
      ]),
    ).toEqual([
      { layer: 'front', width: 800, height: 600, density: 1 },
      { layer: 'back', width: 400, height: 300, density: 0.5 },
    ]);
  });

  it('compares two readings by their numbers', () => {
    const a = layerDensities([{ name: 'frame', ratio: 2, width: 10, height: 10 }]);
    const b = layerDensities([{ name: 'frame', ratio: 2, width: 10, height: 10 }]);
    const c = layerDensities([{ name: 'frame', ratio: 2, width: 11, height: 10 }]);
    expect(sameLayers(a, b)).toBe(true);
    expect(sameLayers(a, c)).toBe(false);
    expect(sameLayers(a, [])).toBe(false);
  });
});
