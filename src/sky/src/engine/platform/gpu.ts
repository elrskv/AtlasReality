// The sky starts on WebGPU only (constitution, article 26; ADR 0006, addendum 1). The client asks the browser
// for the adapter and the device itself and builds three.js's base Renderer on a WebGPUBackend over that
// device: WebGPURenderer is not used, because it hangs a WebGL 2 fallback on itself and, should the
// WebGPU backend fail to start, would ask the canvas for a `webgl2` context. The base Renderer has no
// fallback: a failed start is an error, and the sky shows its message instead.

import { Renderer, StandardNodeLibrary, WebGPUBackend } from 'three/webgpu';

/**
 * The features three.js 0.187's WebGPUBackend asks for when it makes the device itself
 * (`GPUFeatureName` in its WebGPUConstants, not exported): the device gets those the adapter has.
 */
const THREE_FEATURES: ReadonlySet<string> = new Set([
  'core-features-and-limits',
  'depth-clip-control',
  'depth32float-stencil8',
  'texture-compression-bc',
  'texture-compression-bc-sliced-3d',
  'texture-compression-etc2',
  'texture-compression-astc',
  'texture-compression-astc-sliced-3d',
  'timestamp-query',
  'indirect-first-instance',
  'shader-f16',
  'rg11b10ufloat-renderable',
  'bgra8unorm-storage',
  'float32-filterable',
  'float32-blendable',
  'clip-distances',
  'dual-source-blending',
  'subgroups',
  'texture-formats-tier1',
  'texture-formats-tier2',
]);

/** A feature of three's list: the device is asked for it when the adapter has it. */
const isThreeFeature = (name: string): name is GPUFeatureName => THREE_FEATURES.has(name);

/**
 * The adapter three.js asks for: high performance, at the compatibility level (`featureLevel` is newer than
 * the WebGPU types in use, so it is typed here).
 */
const ADAPTER_OPTIONS: GPURequestAdapterOptions & { readonly featureLevel: string } = {
  powerPreference: 'high-performance',
  featureLevel: 'compatibility',
};

/** WebGPU gave a device, but three.js's WebGPU backend could not start on it: the sky cannot be drawn. */
export class WebGpuStartError extends Error {
  constructor(cause: unknown) {
    super('The WebGPU backend did not start', { cause });
    this.name = 'WebGpuStartError';
  }
}

/** Why WebGPU did not start: no API in the browser, no adapter, a software adapter, or no device. */
export type GpuRefusal = 'no-api' | 'no-adapter' | 'software-adapter' | 'no-device';

export type GpuDevice<D = GPUDevice> =
  { readonly ok: true; readonly device: D } | { readonly ok: false; readonly reason: GpuRefusal };

/** What `requestGpu` uses of the browser's adapter: the browser's own `GPUAdapter` is one. */
export interface AdapterSource<D> {
  readonly features: Iterable<string>;
  /** A software adapter: the old spelling of the flag, on the adapter itself. */
  readonly isFallbackAdapter?: boolean;
  /** The current spelling, on the adapter's info. */
  readonly info?: { readonly isFallbackAdapter?: boolean };
  requestDevice(descriptor: { requiredFeatures: GPUFeatureName[] }): Promise<D>;
}

/** What `requestGpu` uses of the browser's `navigator.gpu`: the browser's own `GPU` is one. */
export interface GpuSource<D> {
  requestAdapter(options: GPURequestAdapterOptions): Promise<AdapterSource<D> | null>;
}

/**
 * Ask `gpu` (the browser's `navigator.gpu`, or `undefined` where there is none) for an adapter and a device,
 * as three.js would, at the compatibility level and with every feature of three's list the adapter has; the
 * sky also asks for the high-performance adapter (a laptop's discrete card).
 */
export async function requestGpu<D = GPUDevice>(gpu: GpuSource<D> | undefined): Promise<GpuDevice<D>> {
  if (gpu === undefined) return { ok: false, reason: 'no-api' };
  let adapter: AdapterSource<D> | null;
  try {
    adapter = await gpu.requestAdapter(ADAPTER_OPTIONS);
  } catch {
    adapter = null;
  }
  if (adapter === null) return { ok: false, reason: 'no-adapter' };
  // A software rasteriser is no video card: the PC says so instead of drawing the sky at a crawl.
  if (adapter.isFallbackAdapter === true || adapter.info?.isFallbackAdapter === true) {
    return { ok: false, reason: 'software-adapter' };
  }
  const features = [...adapter.features].filter(isThreeFeature);
  try {
    return { ok: true, device: await adapter.requestDevice({ requiredFeatures: features }) };
  } catch {
    return { ok: false, reason: 'no-device' };
  }
}

/** Whether `device` can time the GPU's work (the meter's «Цена кадра» waits for the GPU with it). */
export const canTimeGpu = (device: GPUDevice): boolean => device.features.has('timestamp-query');

/**
 * three.js's base Renderer on a WebGPU backend over `device`, started; it rejects rather than fall back, and
 * destroys `device` when it does. The renderer's owner destroys the device after disposing the renderer.
 * `timeGpu` turns on timestamp queries, where the device has them.
 */
export async function webGpuRenderer(
  canvas: HTMLCanvasElement,
  device: GPUDevice,
  timeGpu: boolean,
): Promise<Renderer> {
  let backend: WebGPUBackend;
  let renderer: Renderer;
  try {
    const context = webGpuContext(canvas, device);
    backend = new WebGPUBackend({ canvas, context, device, trackTimestamp: timeGpu && canTimeGpu(device) });
    renderer = new Renderer(backend, { antialias: false });
    // What WebGPURenderer would set in its constructor: the node library that maps materials to nodes.
    renderer.library = new StandardNodeLibrary();
  } catch (error: unknown) {
    // webGpuContext has freed the device already.
    if (error instanceof WebGpuStartError) throw error;
    // Nothing was made to free but the device: three.js does not destroy a device handed to it.
    device.destroy();
    throw new WebGpuStartError(error);
  }
  await started(renderer, device);
  // ADR 0006, addendum 1: after the start, the renderer draws through WebGPU. The base Renderer has no other
  // backend to fall back to; the check stands guard should a later three.js swap it.
  if (renderer.backend !== backend) {
    releaseGpu(renderer, device);
    throw new WebGpuStartError(new Error('The renderer did not start on WebGPU'));
  }
  return renderer;
}

/** A device as the start uses it: what to destroy when the start fails. */
export interface Destroyable {
  destroy(): void;
}

/**
 * The canvas's WebGPU context, asked for at the start rather than at the first frame (three.js asks lazily):
 * a browser that gives a device but no context cannot draw either, and says so now, with the message. The
 * canvas is asked for no other context.
 */
export function webGpuContext<C>(canvas: { getContext(kind: 'webgpu'): C | null }, device: Destroyable): C {
  const context = canvas.getContext('webgpu');
  if (context !== null) return context;
  device.destroy();
  throw new WebGpuStartError(new Error('The canvas gave no WebGPU context'));
}

/** Start `renderer`; when it fails, free it and `device`, and say so with WebGpuStartError. */
export async function started(
  renderer: { init(): Promise<unknown>; dispose(): Promise<unknown> },
  device: Destroyable,
): Promise<void> {
  try {
    await renderer.init();
  } catch (error: unknown) {
    // dispose() awaits the failed init again: its rejection is the one being thrown here.
    renderer.dispose().catch(() => undefined);
    // The device was handed in, so three.js leaves it alive: the renderer that failed to start was its owner.
    device.destroy();
    throw new WebGpuStartError(error);
  }
}

/** Free `renderer`, then `device` (three.js does not destroy a device handed to it). */
export function releaseGpu(renderer: Renderer, device: GPUDevice | null): void {
  void renderer
    .dispose()
    .catch(() => undefined)
    .finally(() => {
      device?.destroy();
    });
}
