import { describe, expect, it, vi } from 'vitest';
import { requestGpu, type AdapterSource, type GpuSource } from './gpu';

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
