import { describe, expect, it, vi } from 'vitest';
import {
  requestGpu,
  type AdapterSource,
  type GpuSource,
  started,
  webGpuContext,
  WebGpuStartError,
} from './gpu';

interface StubDevice {
  readonly name: string;
}

/** An adapter with `features` that answers `requestDevice` with `device`, or rejects when it is `null`. */
const adapter = (features: readonly string[], device: StubDevice | null): AdapterSource<StubDevice> => ({
  features,
  requestDevice: vi.fn(() =>
    device === null ? Promise.reject(new Error('refused')) : Promise.resolve(device),
  ),
});

const gpuWith = (answer: AdapterSource<StubDevice> | null): GpuSource<StubDevice> => ({
  requestAdapter: () => Promise.resolve(answer),
});

describe('requestGpu', () => {
  it('refuses where the browser has no WebGPU', async () => {
    expect(await requestGpu<StubDevice>(undefined)).toEqual({ ok: false, reason: 'no-api' });
  });

  it('refuses where the browser gives no adapter, or throws asking for one', async () => {
    expect(await requestGpu(gpuWith(null))).toEqual({ ok: false, reason: 'no-adapter' });
    const throwing: GpuSource<StubDevice> = { requestAdapter: () => Promise.reject(new Error('blocked')) };
    expect(await requestGpu(throwing)).toEqual({ ok: false, reason: 'no-adapter' });
  });

  it('refuses a software adapter, by either spelling of the flag, and asks it for no device', async () => {
    const requestDevice = vi.fn(() => Promise.resolve({ name: 'device' }));
    const old = { features: [], requestDevice, isFallbackAdapter: true };
    const current = { features: [], requestDevice, info: { isFallbackAdapter: true } };
    expect(await requestGpu(gpuWith(old))).toEqual({ ok: false, reason: 'software-adapter' });
    expect(await requestGpu(gpuWith(current))).toEqual({ ok: false, reason: 'software-adapter' });
    expect(requestDevice).not.toHaveBeenCalled();
  });

  it('refuses where the adapter gives no device', async () => {
    expect(await requestGpu(gpuWith(adapter([], null)))).toEqual({ ok: false, reason: 'no-device' });
  });

  it("asks the device for the features of three's list the adapter has, and nothing else", async () => {
    const device = { name: 'device' };
    const requestDevice = vi.fn(() => Promise.resolve(device));
    const features = ['timestamp-query', 'shader-f16', 'chromium-experimental-something'];
    expect(await requestGpu(gpuWith({ features, requestDevice }))).toEqual({ ok: true, device });
    expect(requestDevice).toHaveBeenCalledWith({ requiredFeatures: ['timestamp-query', 'shader-f16'] });
  });
});

describe('the start of the renderer', () => {
  it('frees the renderer and the device when init fails, and says WebGPU did not start', async () => {
    const destroy = vi.fn();
    const dispose = vi.fn(() => Promise.reject(new Error('init failed')));
    const renderer = { init: () => Promise.reject(new Error('init failed')), dispose };
    await expect(started(renderer, { destroy })).rejects.toBeInstanceOf(WebGpuStartError);
    expect(dispose).toHaveBeenCalledOnce();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('keeps the device of a renderer that started', async () => {
    const destroy = vi.fn();
    await started({ init: () => Promise.resolve(), dispose: () => Promise.resolve() }, { destroy });
    expect(destroy).not.toHaveBeenCalled();
  });

  it('asks the canvas for a WebGPU context only, and frees the device when there is none', () => {
    const destroy = vi.fn();
    const asked: string[] = [];
    const canvas = (context: object | null) => ({
      getContext: (kind: 'webgpu') => {
        asked.push(kind);
        return context;
      },
    });
    const context = {};
    expect(webGpuContext(canvas(context), { destroy })).toBe(context);
    expect(() => webGpuContext(canvas(null), { destroy })).toThrow(WebGpuStartError);
    expect(asked).toEqual(['webgpu', 'webgpu']);
    expect(destroy).toHaveBeenCalledOnce();
  });
});
