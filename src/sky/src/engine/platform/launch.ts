// How the renderer starts (ADR 0006, addendum 2; plan F001 1.2, «Запуск»): the tier is already chosen, and
// this asks the browser for exactly what the tier needs. `full` — WebGPU only, never a `webgl2` context;
// `simple` — WebGL 2 only, never `navigator.gpu` nor a `webgpu` context. Whatever fails, the sky ends on a
// message; nothing falls from one tier to the other by itself.

import type { QualityTier } from '../../game/core/quality';
import { requestGpu, type GpuSource } from './gpu';
import type { ExtensionSource, WebGlGrant } from './webgl';

/** What `launchRenderer` asks of the browser and of the renderers; the assembly gives the real ones. */
export interface LaunchParts<D, R, C extends ExtensionSource> {
  /** The browser's `navigator.gpu`, or `undefined`; called for the full tier only. */
  readonly gpu: () => GpuSource<D> | undefined;
  /** The canvas's `webgl2` context; called for the simple tier only. */
  readonly webGl: () => WebGlGrant<C> | null;
  /** The renderer on the WebGPU device; rejects, freeing the device, when it cannot start. */
  readonly fullRenderer: (device: D) => Promise<R>;
  /** The renderer on the WebGL 2 context; rejects when it cannot start. */
  readonly simpleRenderer: (grant: WebGlGrant<C>) => Promise<R>;
}

/** The screen the sky ends on when it does not start: `Boot`'s phase. */
export type LaunchRefusal = 'gpu-refused' | 'no-3d' | 'failed';

export type Launch<D, R, C extends ExtensionSource> =
  | {
      readonly ok: true;
      readonly tier: QualityTier;
      readonly renderer: R;
      /** The WebGPU device (full tier), whose owner destroys it after the renderer. */
      readonly device: D | null;
      /** The WebGL 2 context and what it can do (simple tier). */
      readonly grant: WebGlGrant<C> | null;
    }
  | { readonly ok: false; readonly phase: LaunchRefusal };

/** Start the renderer for `tier`. */
export async function launchRenderer<D, R, C extends ExtensionSource>(
  tier: QualityTier,
  parts: LaunchParts<D, R, C>,
): Promise<Launch<D, R, C>> {
  return tier === 'full' ? launchFull(parts) : launchSimple(parts);
}

async function launchFull<D, R, C extends ExtensionSource>(
  parts: LaunchParts<D, R, C>,
): Promise<Launch<D, R, C>> {
  const gpu = await requestGpu(parts.gpu());
  if (!gpu.ok) {
    console.warn('WebGPU did not start:', gpu.reason);
    return { ok: false, phase: 'gpu-refused' };
  }
  try {
    return {
      ok: true,
      tier: 'full',
      renderer: await parts.fullRenderer(gpu.device),
      device: gpu.device,
      grant: null,
    };
  } catch (error: unknown) {
    console.warn('The renderer did not start on WebGPU:', error);
    return { ok: false, phase: 'gpu-refused' };
  }
}

async function launchSimple<D, R, C extends ExtensionSource>(
  parts: LaunchParts<D, R, C>,
): Promise<Launch<D, R, C>> {
  const grant = parts.webGl();
  if (grant === null) return { ok: false, phase: 'no-3d' };
  try {
    return { ok: true, tier: 'simple', renderer: await parts.simpleRenderer(grant), device: null, grant };
  } catch (error: unknown) {
    console.error('The renderer did not start on WebGL 2:', error);
    return { ok: false, phase: 'failed' };
  }
}
