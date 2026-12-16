// ADR 0006, addendum 2, test 7: a WebGL 2 context without half-float or float colour targets gets the way-out
// chain — the scene in the renderer's own `RGBA8` target, no bloom (it needs float targets) — and the frame
// is drawn through it. three's nodes are stood in for: what is checked is which of them the chain is built
// of; that a real WebGL 2 draws its first frame is the browser check with `?tier=simple&chain=rgba8`.

import type * as Three from 'three/webgpu';
import { Camera, Scene, UnsignedByteType, type Renderer } from 'three/webgpu';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => {
  const rttTypes: unknown[] = [];
  return { bloom: 0, fxaa: 0, rttTypes, renders: 0, disposed: 0 };
});

/** A node that answers what the chain asks of one. */
const node = (): { add: () => unknown; dispose: () => void; getTextureNode: () => unknown } => ({
  add: () => node(),
  dispose: () => {
    made.disposed += 1;
  },
  getTextureNode: () => node(),
});

vi.mock('three/addons/tsl/display/BloomNode.js', () => ({
  bloom: () => {
    made.bloom += 1;
    return node();
  },
}));

vi.mock('three/addons/tsl/display/FXAANode.js', () => ({
  fxaa: () => {
    made.fxaa += 1;
    return node();
  },
}));

vi.mock('three/tsl', () => ({
  pass: () => node(),
  renderOutput: () => node(),
  rtt: (_node: unknown, _w: unknown, _h: unknown, options: { type: unknown }) => {
    made.rttTypes.push(options.type);
    return node();
  },
}));

vi.mock('three/webgpu', async (original) => ({
  ...(await original<typeof Three>()),
  RenderPipeline: class {
    outputNode: unknown = null;
    outputColorTransform = true;
    render(): void {
      made.renders += 1;
    }
    dispose(): void {}
  },
}));

const { FrameChain } = await import('./frame');

/** A WebGL 2 renderer made for the `rgba8` chain: its own targets are `RGBA8` (`webGlRenderer`). */
// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- a stand-in: the chain asks the renderer only for its targets' type, and a real one needs a GPU
const renderer = { getOutputBufferType: () => UnsignedByteType } as unknown as Renderer;

beforeEach(() => {
  made.bloom = 0;
  made.fxaa = 0;
  made.rttTypes.length = 0;
  made.renders = 0;
  made.disposed = 0;
});

describe('the frame chain, test 7 of ADR 0006, addendum 2', () => {
  it('on `rgba8` has no bloom, tone-maps into the renderer’s own RGBA8 target before FXAA, and draws', () => {
    const chain = new FrameChain(renderer, new Scene(), new Camera(), 0, 'rgba8');
    expect(made.bloom).toBe(0);
    expect(made.fxaa).toBe(1);
    expect(made.rttTypes).toEqual([UnsignedByteType]);
    chain.render();
    expect(made.renders).toBe(1);
    chain.dispose();
    // The scene pass and the tone-mapped target: no bloom to free.
    expect(made.disposed).toBe(2);
  });

  it('on `hdr` keeps the bloom', () => {
    const chain = new FrameChain(renderer, new Scene(), new Camera(), 0, 'hdr');
    expect(made.bloom).toBe(1);
    chain.dispose();
    expect(made.disposed).toBe(3);
  });
});
