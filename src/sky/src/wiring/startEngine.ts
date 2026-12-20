// The renderer's start-up: the assembly's step that makes the renderer for a tier and builds the engine
// over it (plan F001 1.2, «Запуск»). Like `main.ts` it knows every layer and holds no game logic.

import type { Renderer } from 'three/webgpu';
import { exposeMemory } from '../engine/meter/debugMemory';
import { Engine } from '../engine/scene/engine';
import { webGpuRenderer } from '../engine/platform/gpu';
import { launchRenderer, type LaunchRefusal } from '../engine/platform/launch';
import { requestWebGl, webGlRenderer } from '../engine/platform/webgl';
import type { FrameMeter } from '../game/meter/frameStats';
import { chainFor, type FrameChainKind, type QualityTier } from '../game/core/quality';

/** What the start needs from the page. */
export interface EngineStart {
  readonly canvas: HTMLCanvasElement;
  readonly tier: QualityTier;
  readonly meter: FrameMeter;
  /** The meter's panel is open: the renderer is made with time queries. */
  readonly timeGpu: boolean;
  /** The game's step, run before every frame. */
  readonly update: (seconds: number) => void;
  /** The address's `chain` option, or `null`. */
  readonly requestedChain: string | null;
  /** The simple tier lost its video card after the start. */
  readonly lost: () => void;
  /** Says in the console which way the start went (the assembly's own log). */
  readonly note: (text: string) => void;
}

/**
 * Start the renderer for `tier` and build its shaders (plan F001 1.2, «Запуск»); when it cannot, say which
 * screen the sky ends on, with everything that was made freed. On the PC a renderer that starts and then
 * fails to build its shaders is a WebGPU refusal too; on WebGL 2 it is a failed start.
 */
export async function startEngine(start: EngineStart): Promise<Engine | LaunchRefusal> {
  const { canvas, tier, meter, timeGpu, update, requestedChain, lost, note } = start;
  // The full tier draws `hdr`; the simple tier's chain is chosen from the context it was given.
  let chain: FrameChainKind = 'hdr';
  // The simple tier's context: the meter waits on a fence in it where it has no time queries (T51).
  let gl: WebGL2RenderingContext | null = null;
  let timed = timeGpu;
  const launched = await launchRenderer<GPUDevice, Renderer, WebGL2RenderingContext>(tier, {
    gpu: () => ('gpu' in navigator ? navigator.gpu : undefined),
    webGl: () => requestWebGl<WebGL2RenderingContext>(canvas),
    fullRenderer: (device) => webGpuRenderer(canvas, device, timeGpu),
    // Time queries only with the meter open: unread, they would only fill the pool.
    simpleRenderer: (grant) => {
      chain = chainFor(grant, { requested: requestedChain, development: !import.meta.env.PROD });
      note(`The simple tier draws the ${chain} frame chain`);
      gl = grant.context;
      timed = timeGpu && grant.timer;
      return webGlRenderer(canvas, grant, { chain, timeGpu });
    },
  });
  if (!launched.ok) return launched.phase;
  let engine: Engine | null = null;
  try {
    engine = Engine.create(
      canvas,
      { tier, renderer: launched.renderer, device: launched.device, timeGpu: timed, chain, gl },
      {
        update,
        frameStarted: (at) => {
          meter.frame(at);
        },
        reportFrame: (stats) => {
          meter.report(stats);
        },
        lost,
      },
    );
    await engine.prepare();
    exposeMemory(launched.renderer, window.location.search);
    return engine;
  } catch (error: unknown) {
    console.error('The renderer failed to start:', error);
    engine?.dispose();
    return tier === 'full' ? 'gpu-refused' : 'failed';
  }
}
