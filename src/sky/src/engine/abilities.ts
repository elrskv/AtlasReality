// What this browser can draw with. The choice of tier from these abilities is a game rule (game/quality.ts).

import type { GraphicsAbilities } from '../game/quality';

async function hasWebGpu(): Promise<boolean> {
  if (!('gpu' in navigator)) return false;
  try {
    return (await navigator.gpu.requestAdapter()) !== null;
  } catch {
    // A browser that exposes the API but refuses an adapter cannot draw with WebGPU.
    return false;
  }
}

function hasWebGl2(): boolean {
  const probe = document.createElement('canvas');
  const context = probe.getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
}

export async function detectAbilities(): Promise<GraphicsAbilities> {
  return { webgpu: await hasWebGpu(), webgl2: hasWebGl2() };
}
