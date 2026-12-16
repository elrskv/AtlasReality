import { describe, expect, it, vi } from 'vitest';
import { requestWebGl, WebGlStartError, startedOnWebGl } from './webgl';

interface StubContext {
  getExtension(name: string): object | null;
}

/** A canvas that gives `context` (or nothing) to `getContext` and records what it was asked for. */
const canvas = (context: StubContext | null) => {
  const asked: string[] = [];
  return {
    asked,
    getContext: (kind: 'webgl2') => {
      asked.push(kind);
      return context;
    },
  };
};

const contextWith = (extensions: readonly string[]): StubContext => ({
  getExtension: (name) => (extensions.includes(name) ? {} : null),
});

describe('requestWebGl', () => {
  it('asks the canvas for webgl2 and nothing else, and refuses when it gives none', () => {
    const none = canvas(null);
    expect(requestWebGl(none)).toBeNull();
    expect(none.asked).toEqual(['webgl2']);
  });

  it('reads the extensions the frame chain and the meter depend on', () => {
    const context = contextWith(['EXT_color_buffer_half_float', 'EXT_disjoint_timer_query_webgl2']);
    const grant = requestWebGl(canvas(context));
    expect(grant).toEqual({ context, halfFloat: true, float: false, timer: true });
  });

  it('reports a context with none of them', () => {
    const context = contextWith([]);
    expect(requestWebGl(canvas(context))).toEqual({ context, halfFloat: false, float: false, timer: false });
  });
});

describe('the start on WebGL', () => {
  it('frees the renderer and says WebGL did not start when init fails', async () => {
    const dispose = vi.fn(() => Promise.resolve());
    const renderer = { init: () => Promise.reject(new Error('init failed')), dispose, backend: {} };
    await expect(startedOnWebGl(renderer)).rejects.toBeInstanceOf(WebGlStartError);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('refuses a renderer that started on another backend', async () => {
    const dispose = vi.fn(() => Promise.resolve());
    const renderer = { init: () => Promise.resolve(), dispose, backend: { isWebGPUBackend: true } };
    await expect(startedOnWebGl(renderer)).rejects.toBeInstanceOf(WebGlStartError);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('keeps a renderer that started on the WebGL backend', async () => {
    const dispose = vi.fn(() => Promise.resolve());
    const renderer = { init: () => Promise.resolve(), dispose, backend: { isWebGLBackend: true } };
    await startedOnWebGl(renderer);
    expect(dispose).not.toHaveBeenCalled();
  });
});
