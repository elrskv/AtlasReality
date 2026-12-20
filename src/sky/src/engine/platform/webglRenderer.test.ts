// ADR 0006, addendum 2, test 7, the renderer's side: a WebGL 2 context with neither colour-buffer extension
// gets the `rgba8` chain, and the renderer is made with targets of `RGBA8` (`UnsignedByteType`) — the frame
// chain's own targets follow it (`frame.test.ts`). three's renderer and backend are stood in for.

import { HalfFloatType, UnsignedByteType } from 'three/webgpu';
import type * as Three from 'three/webgpu';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chainFor } from '../../game/core/quality';

const made = vi.hoisted(() => {
  const options: unknown[] = [];
  return { options };
});

vi.mock('three/webgpu', async (original) => ({
  ...(await original<typeof Three>()),
  WebGLBackend: class {
    readonly isWebGLBackend = true;
  },
  StandardNodeLibrary: class {
    readonly isNodeLibrary = true;
  },
  Renderer: class {
    library: unknown = null;
    constructor(
      readonly backend: unknown,
      options: unknown,
    ) {
      made.options.push(options);
    }
    init(): Promise<void> {
      return Promise.resolve();
    }
    dispose(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

const { requestWebGl, webGlRenderer } = await import('./webgl');

/** A `webgl2` context that has the extensions named, and nothing else. */
const contextWith = (extensions: readonly string[]) => ({
  getExtension: (name: string): object | null => (extensions.includes(name) ? {} : null),
});

/** The production start on WebGL over a stand-in canvas whose context has `extensions`. */
async function started(extensions: readonly string[]): Promise<unknown> {
  const context = contextWith(extensions);
  const grant = requestWebGl({ getContext: () => context });
  if (grant === null) throw new Error('no context');
  const chain = chainFor(grant, { requested: null, development: false });
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- stand-ins for the browser's canvas and context: the backend that would read them is stood in for too
  await webGlRenderer({} as HTMLCanvasElement, grant as unknown as Parameters<typeof webGlRenderer>[1], {
    chain,
    timeGpu: false,
  });
  return made.options.at(-1);
}

beforeEach(() => {
  made.options.length = 0;
});

describe('the renderer on WebGL, test 7 of ADR 0006, addendum 2', () => {
  it('has RGBA8 targets where the context has neither colour-buffer extension', async () => {
    expect(await started([])).toMatchObject({ outputBufferType: UnsignedByteType });
  });

  it('has RGBA16F targets where the context has either', async () => {
    expect(await started(['EXT_color_buffer_half_float'])).toMatchObject({ outputBufferType: HalfFloatType });
    expect(await started(['EXT_color_buffer_float'])).toMatchObject({ outputBufferType: HalfFloatType });
  });
});
