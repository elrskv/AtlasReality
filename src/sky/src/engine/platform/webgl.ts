// The simple tier starts on WebGL 2 (constitution, article 26; ADR 0006, addendum 2): the mirror of gpu.ts.
// The client asks the canvas for the `webgl2` context itself and hands it to three.js: the type of the
// frame's targets is fixed when the renderer is made (`outputBufferType`), and it depends on which colour
// extensions the context has, which only a context can tell. This module never touches `navigator.gpu` and
// never asks the canvas for `webgpu`.

import { HalfFloatType, Renderer, StandardNodeLibrary, UnsignedByteType, WebGLBackend } from 'three/webgpu';
import type { FrameChainKind } from '../../game/core/quality';

/**
 * The context attributes three.js would ask for itself (`WebGLBackend.init`: `alpha: true`, no MSAA — the
 * simple tier smooths with FXAA — the depth buffer of `Renderer`'s defaults, no stencil), and the card of a
 * laptop with two.
 */
const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
};

/** What `requestWebGl` uses of the context: the browser's own `WebGL2RenderingContext` is one. */
export interface ExtensionSource {
  getExtension(name: string): unknown;
}

/** A `webgl2` context and what it can do that the sky depends on. */
export interface WebGlGrant<C extends ExtensionSource = WebGL2RenderingContext> {
  readonly context: C;
  /** `EXT_color_buffer_half_float`: the scene may be drawn into `RGBA16F` targets. */
  readonly halfFloat: boolean;
  /** `EXT_color_buffer_float`: the same, by the other extension. */
  readonly float: boolean;
  /** `EXT_disjoint_timer_query_webgl2`: the meter's «Цена кадра» can ask the card for the time. */
  readonly timer: boolean;
}

/** The renderer could not start on the WebGL 2 context the browser gave. */
export class WebGlStartError extends Error {
  constructor(cause: unknown) {
    super('The WebGL backend did not start', { cause });
    this.name = 'WebGlStartError';
  }
}

/**
 * Ask `canvas` for a `webgl2` context; `null` where the browser gives none. The canvas is asked for no other
 * context. Reading the extensions here enables them where three.js needs them enabled to draw into.
 */
export function requestWebGl<C extends ExtensionSource>(canvas: {
  getContext(kind: 'webgl2', attributes: WebGLContextAttributes): C | null;
}): WebGlGrant<C> | null {
  const context = canvas.getContext('webgl2', CONTEXT_ATTRIBUTES);
  if (context === null) return null;
  const has = (name: string): boolean => context.getExtension(name) !== null;
  return {
    context,
    halfFloat: has('EXT_color_buffer_half_float'),
    float: has('EXT_color_buffer_float'),
    timer: has('EXT_disjoint_timer_query_webgl2'),
  };
}

/** What `startedOnWebGl` uses of the renderer. */
export interface Startable {
  init(): Promise<unknown>;
  dispose(): Promise<unknown>;
  readonly backend: object;
}

/** Start `renderer`; when it fails or did not start on WebGL, free it and say so with WebGlStartError. */
export async function startedOnWebGl(renderer: Startable): Promise<void> {
  try {
    await renderer.init();
  } catch (error: unknown) {
    // dispose() awaits the failed init again: its rejection is the one being thrown here.
    renderer.dispose().catch(() => undefined);
    throw new WebGlStartError(error);
  }
  // ADR 0006, addendum 2: after the start the simple tier draws through WebGL, nothing else.
  if (!('isWebGLBackend' in renderer.backend) || renderer.backend.isWebGLBackend !== true) {
    renderer.dispose().catch(() => undefined);
    throw new WebGlStartError(new Error('The renderer did not start on WebGL'));
  }
}

/**
 * three.js's base Renderer on a WebGL backend over `grant`'s context, started. The frame's targets are
 * `RGBA16F` on the `hdr` chain and `RGBA8` on the `rgba8` one. `timeGpu` turns on time queries where the
 * context has them. It is `WebGPURenderer({ forceWebGL: true })` without its types, which cannot carry a
 * WebGL context in `context`; three.js 0.187's `WebGLBackend` reads it from its parameters all the same.
 */
export async function webGlRenderer(
  canvas: HTMLCanvasElement,
  grant: WebGlGrant,
  options: { readonly chain: FrameChainKind; readonly timeGpu: boolean },
): Promise<Renderer> {
  // A variable, not a literal: `WebGLBackendParameters` does not list `context`.
  const parameters = { canvas, context: grant.context, trackTimestamp: options.timeGpu && grant.timer };
  const backend = new WebGLBackend(parameters);
  const renderer = new Renderer(backend, {
    antialias: false,
    outputBufferType: options.chain === 'rgba8' ? UnsignedByteType : HalfFloatType,
  });
  // What WebGPURenderer would set in its constructor: the node library that maps materials to nodes.
  renderer.library = new StandardNodeLibrary();
  await startedOnWebGl(renderer);
  return renderer;
}
