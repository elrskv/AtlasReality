// Probe 029: the renderer and the frame of the page. It starts the simple tier the way the product does
// (WebGL 2, `webgl.ts`), and draws the sky in one of the four variants:
//   a  the whole frame at pixel ratio min(dpr, 1.25), as the product now does;
//   b  the whole frame at the full dpr;
//   c  the backdrop and the nebula in their own pass at min(dpr, 1.25), the rest over it at the full dpr;
//   d  c, and the knowledge stars as light discs instead of spheres.

import { ACESFilmicToneMapping, Color, Scene, type Renderer } from 'three/webgpu';
import { FrameChain } from '../../src/engine/frame';
import { EXPOSURE, SPACE_COLOUR, TIER_LOOK } from '../../src/engine/look';
import { gpuWaiter, medianFrameMs, type GpuWait } from '../../src/engine/meter';
import { requestWebGl, webGlRenderer } from '../../src/engine/webgl';
import { chainFor, type FrameChainKind } from '../../src/game/quality';
import { BackLayer } from './layers';
import { OrbitCamera } from './orbit';
import { Sky, type Variant } from './sky';

const LOOK = TIER_LOOK.simple;

export interface RigOptions {
  readonly variant: Variant;
  /** The device pixel ratio to draw for (the page's own, or the `?dpr=` override). */
  readonly dpr: number;
  /** Ask the card for timestamps (where it has them) when measuring; else a fence is used. */
  readonly timer: boolean;
}

export class Rig {
  readonly orbit = new OrbitCamera();
  readonly viewport = { width: 1, height: 1 };
  private readonly scene = new Scene();
  private readonly layer: BackLayer | null;
  private readonly chain: FrameChain;
  private readonly wait: GpuWait | null;
  private readonly observer: ResizeObserver;
  private lastAt: number | null = null;
  /** Called after every frame is drawn, the camera where the frame was drawn from. */
  afterFrame: (() => void) | null = null;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly renderer: Renderer,
    readonly sky: Sky,
    readonly options: RigOptions,
    readonly kind: FrameChainKind,
    gl: WebGL2RenderingContext,
  ) {
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    this.layer = options.variant === 'c' || options.variant === 'd' ? new BackLayer(kind) : null;
    this.assemble();
    this.chain = new FrameChain(renderer, this.scene, this.orbit.camera, LOOK.msaaSamples, kind, LOOK.bloom);
    this.wait = gpuWaiter(renderer, { timeGpu: options.timer, device: null, gl });
    this.observer = new ResizeObserver(() => {
      this.resize();
    });
    this.observer.observe(canvas);
    this.resize();
  }

  /** Start the simple tier on `canvas` and make the page's sky; rejects where there is no WebGL 2. */
  static async create(canvas: HTMLCanvasElement, options: RigOptions): Promise<Rig> {
    const grant = requestWebGl<WebGL2RenderingContext>(canvas);
    if (grant === null) throw new Error('No WebGL 2 context');
    const kind = chainFor(grant, { requested: null, development: false });
    const renderer = await webGlRenderer(canvas, grant, { chain: kind, timeGpu: options.timer });
    const sky = new Sky(options.variant);
    await sky.prepare(renderer);
    const rig = new Rig(canvas, renderer, sky, options, kind, grant.context);
    await rig.warm();
    return rig;
  }

  /** The pixel ratio of the whole frame (a, b) or of the near layer (c, d), and of the far layer. */
  get ratios(): { near: number; far: number } {
    const capped = Math.min(this.options.dpr, LOOK.maxPixelRatio);
    return { near: this.options.variant === 'a' ? capped : this.options.dpr, far: capped };
  }

  /** The drawing buffer, and the far layer's target where there is one, in pixels. */
  get sizes(): { buffer: string; far: string } {
    const { width, height } = this.canvas;
    const far =
      this.layer === null ? '-' : `${String(this.layer.size.width)}x${String(this.layer.size.height)}`;
    return { buffer: `${String(width)}x${String(height)}`, far };
  }

  /** Advance the sky and draw one frame, the far layer first where there is one. */
  frame(at: number): void {
    const seconds = this.lastAt === null ? 0 : Math.min((at - this.lastAt) / 1000, 0.1);
    this.lastAt = at;
    this.step(seconds);
  }

  /** The median cost of `frames` frames, ms, until the card has finished each; null where it cannot be told. */
  async cost(frames: number): Promise<{ ms: number; precision: string } | null> {
    if (this.wait === null) return null;
    void this.renderer.setAnimationLoop(null);
    try {
      const ms = await medianFrameMs(
        frames,
        () => {
          this.step(0.016);
        },
        this.wait.wait,
      );
      return ms === null ? null : { ms, precision: this.wait.precision };
    } finally {
      this.start();
    }
  }

  start(): void {
    void this.renderer.setAnimationLoop((time) => {
      this.frame(time);
    });
  }

  private step(seconds: number): void {
    this.orbit.update(seconds);
    this.sky.update(seconds, this.orbit.camera.position);
    this.layer?.render(this.renderer, this.orbit.camera);
    this.chain.render();
    this.afterFrame?.();
  }

  /** Put the parts into their scenes: all in one for a and b, split for c and d. */
  private assemble(): void {
    if (this.layer === null) {
      this.scene.background = new Color(SPACE_COLOUR);
      this.scene.add(...this.sky.far, ...this.sky.near);
      return;
    }
    this.layer.scene.add(...this.sky.far);
    this.scene.add(this.layer.quad, ...this.sky.near);
  }

  /** Build every shader now, so the first measured frame is not a compile. */
  private async warm(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.orbit.camera);
    this.step(0);
  }

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    const { near, far } = this.ratios;
    this.renderer.setPixelRatio(near);
    this.renderer.setSize(width, height, false);
    this.layer?.setSize(Math.round(width * far), Math.round(height * far));
    this.viewport.width = width;
    this.viewport.height = height;
    this.orbit.setAspect(width / height);
    this.sky.setHeight(height);
  }
}
