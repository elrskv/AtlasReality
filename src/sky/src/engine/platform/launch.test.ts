import { describe, expect, it, vi } from 'vitest';
import type { QualityTier } from '../../game/core/quality';
import { launchRenderer, type LaunchParts } from './launch';
import { WebGpuStartError, type AdapterSource, type GpuSource } from './gpu';
import { WebGlStartError, type ExtensionSource, type WebGlGrant } from './webgl';

interface Dev {
  readonly name: string;
}

const device: Dev = { name: 'device' };
const context: ExtensionSource = { getExtension: () => null };
const grant: WebGlGrant<ExtensionSource> = { context, halfFloat: true, float: false, timer: false };

type Parts = LaunchParts<Dev, string, ExtensionSource>;

const adapterWith = (override: Partial<AdapterSource<Dev>>): AdapterSource<Dev> => ({
  features: [],
  requestDevice: () => Promise.resolve(device),
  ...override,
});

/** Parts that start fine, with spies on every ask of the browser; `override` changes what a test needs. */
function parts(override: Partial<Parts> = {}) {
  const requestAdapter = vi.fn(() => Promise.resolve<AdapterSource<Dev> | null>(adapterWith({})));
  const gpu = vi.fn((): GpuSource<Dev> | undefined => ({ requestAdapter }));
  const webGl = vi.fn((): WebGlGrant<ExtensionSource> | null => grant);
  const full = vi.fn(() => Promise.resolve('full-renderer'));
  const simple = vi.fn(() => Promise.resolve('simple-renderer'));
  const all: Parts = { gpu, webGl, fullRenderer: full, simpleRenderer: simple, ...override };
  return { all, gpu, requestAdapter, webGl, full, simple };
}

const launch = (tier: QualityTier, p: Parts) => launchRenderer(tier, p);

describe('launchRenderer, tests 1 and 4: the simple tier asks WebGPU for nothing', () => {
  it('starts on WebGL without reading navigator.gpu or asking for an adapter', async () => {
    const p = parts();
    const result = await launch('simple', p.all);
    expect(result).toEqual({ ok: true, tier: 'simple', renderer: 'simple-renderer', device: null, grant });
    expect(p.gpu).not.toHaveBeenCalled();
    expect(p.requestAdapter).not.toHaveBeenCalled();
    expect(p.full).not.toHaveBeenCalled();
  });
});

describe('launchRenderer, tests 2 and 3: the full tier refuses with the link and never asks for webgl2', () => {
  it('refuses where there is no WebGPU, no adapter, a software adapter or no device', async () => {
    const adapters: (AdapterSource<Dev> | null)[] = [
      null,
      adapterWith({ isFallbackAdapter: true }),
      adapterWith({ requestDevice: () => Promise.reject(new Error('refused')) }),
    ];
    const sources: (GpuSource<Dev> | undefined)[] = [
      undefined,
      ...adapters.map((adapter) => ({ requestAdapter: () => Promise.resolve(adapter) })),
    ];
    for (const source of sources) {
      const p = parts({ gpu: () => source });
      expect(await launch('full', p.all)).toEqual({ ok: false, phase: 'gpu-refused' });
      expect(p.webGl).not.toHaveBeenCalled();
      expect(p.full).not.toHaveBeenCalled();
    }
  });

  it('refuses when the WebGPU backend does not start', async () => {
    const p = parts({ fullRenderer: () => Promise.reject(new WebGpuStartError(new Error('init'))) });
    expect(await launch('full', p.all)).toEqual({ ok: false, phase: 'gpu-refused' });
    expect(p.webGl).not.toHaveBeenCalled();
  });

  it('starts on the device it got and hands it over', async () => {
    const p = parts();
    expect(await launch('full', p.all)).toEqual({
      ok: true,
      tier: 'full',
      renderer: 'full-renderer',
      device,
      grant: null,
    });
    expect(p.full).toHaveBeenCalledWith(device);
    expect(p.webGl).not.toHaveBeenCalled();
  });
});

describe('launchRenderer, test 5: the simple tier without WebGL 2', () => {
  it('says there is no 3D, without a link', async () => {
    const p = parts({ webGl: () => null });
    expect(await launch('simple', p.all)).toEqual({ ok: false, phase: 'no-3d' });
    expect(p.simple).not.toHaveBeenCalled();
  });

  it('says the start failed when WebGL 2 was given and the renderer did not start', async () => {
    const p = parts({ simpleRenderer: () => Promise.reject(new WebGlStartError(new Error('init'))) });
    expect(await launch('simple', p.all)).toEqual({ ok: false, phase: 'failed' });
  });
});
