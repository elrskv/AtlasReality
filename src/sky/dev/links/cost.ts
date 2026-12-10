// Probe 027: the cost of a frame. The browser's frame callback is taken over: the next frame is drawn only
// when the GPU has finished the last, so frames run back to back and the time of each is the real cost
// (CPU and GPU), not the 16.7 ms of the screen's rhythm. Works in a hidden tab too.

import { WebGLBackend, WebGPUBackend, type Renderer } from 'three/webgpu';

export interface CostReport {
  readonly scene: string;
  readonly simple: boolean;
  readonly links: boolean;
  readonly backend: string;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly averageMs: number;
}

async function waitGpu(renderer: Renderer): Promise<void> {
  // The backends keep the device and the context as members three's types do not declare.
  const backend = renderer.backend;
  if (backend instanceof WebGPUBackend && 'device' in backend && backend.device instanceof GPUDevice) {
    await backend.device.queue.onSubmittedWorkDone();
  } else if (
    backend instanceof WebGLBackend &&
    'gl' in backend &&
    backend.gl instanceof WebGL2RenderingContext
  ) {
    const gl = backend.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export async function measureCost(
  renderer: Renderer,
  about: { scene: string; simple: boolean; links: boolean },
  frames = 300,
): Promise<CostReport> {
  const original = window.requestAnimationFrame.bind(window);
  const held: { next: FrameRequestCallback | null } = { next: null };
  window.requestAnimationFrame = (callback) => {
    held.next = callback;
    return 0;
  };
  const samples: number[] = [];
  for (let i = 0; i < frames + 20; i++) {
    while (held.next === null) await sleep(5);
    const draw = held.next;
    held.next = null;
    const started = performance.now();
    draw(started);
    await waitGpu(renderer);
    if (i >= 20) samples.push(performance.now() - started);
  }
  window.requestAnimationFrame = original;
  if (held.next !== null) original(held.next);
  samples.sort((a, b) => a - b);
  const at = (share: number): number => samples[Math.floor(samples.length * share)] ?? 0;
  const round = (x: number): number => Math.round(x * 100) / 100;
  const total = samples.reduce((sum, x) => sum + x, 0);
  return {
    ...about,
    backend: renderer.backend instanceof WebGPUBackend ? 'WebGPU' : 'WebGL 2',
    width: renderer.domElement.width,
    height: renderer.domElement.height,
    frames: samples.length,
    medianMs: round(at(0.5)),
    p95Ms: round(at(0.95)),
    averageMs: round(total / samples.length),
  };
}
