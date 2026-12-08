import { describe, expect, it } from 'vitest';
import { chooseTier } from './quality';

const both = { webgpu: true, webgl2: true };

describe('chooseTier', () => {
  it('chooses full where WebGPU is available', () => {
    expect(chooseTier(null, both)).toEqual({ supported: true, tier: 'full' });
  });

  it('falls back to simple without WebGPU', () => {
    expect(chooseTier(null, { webgpu: false, webgl2: true })).toEqual({ supported: true, tier: 'simple' });
  });

  it('honours a requested tier the browser can draw', () => {
    expect(chooseTier('simple', both)).toEqual({ supported: true, tier: 'simple' });
  });

  it('does not honour full without WebGPU', () => {
    expect(chooseTier('full', { webgpu: false, webgl2: true })).toEqual({ supported: true, tier: 'simple' });
  });

  it('ignores an unknown request', () => {
    expect(chooseTier('max', both)).toEqual({ supported: true, tier: 'full' });
  });

  it('keeps full when simple is requested but WebGL 2 is missing', () => {
    expect(chooseTier('simple', { webgpu: true, webgl2: false })).toEqual({ supported: true, tier: 'full' });
  });

  it('reports a browser that can draw nothing', () => {
    expect(chooseTier(null, { webgpu: false, webgl2: false })).toEqual({ supported: false });
  });
});
