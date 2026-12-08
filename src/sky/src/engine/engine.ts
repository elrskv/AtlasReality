// The renderer, the scene and the frame loop. The engine draws what the game state says; it owns every
// GPU object it creates and frees them in dispose() (frontend standard, section 4).

import { Color, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import type { FrameStats } from '../game/frameStats';
import type { QualityTier } from '../game/quality';
import { FAR_PLANE, FIELD_OF_VIEW_DEG, MAX_PIXEL_RATIO, NEAR_PLANE, SPACE_COLOUR } from './look';
import { FrameClock } from './meter';

export interface EngineHooks {
  /** Advance the game by `seconds`; called once per frame before drawing. */
  readonly update: (seconds: number) => void;
  /** Averaged frame times, a few times a second. */
  readonly reportFrame: (stats: FrameStats) => void;
}

export class Engine {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, NEAR_PLANE, FAR_PLANE);
  private readonly resizeObserver: ResizeObserver;
  private readonly clock: FrameClock;
  private pixelRatioQuery: MediaQueryList | null = null;
  private readonly onPixelRatioChange = (): void => {
    this.resize();
  };

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: WebGPURenderer,
    private readonly hooks: EngineHooks,
    /** The tier actually drawn: `full` asked for on a device that refuses WebGPU falls back to `simple`. */
    readonly tier: QualityTier,
  ) {
    this.scene.background = new Color(SPACE_COLOUR);
    this.clock = new FrameClock(hooks.reportFrame);
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  /** Create the renderer for `tier` on `canvas`. `simple` forces WebGL 2 even where WebGPU exists. */
  static async create(canvas: HTMLCanvasElement, tier: QualityTier, hooks: EngineHooks): Promise<Engine> {
    const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: tier === 'simple' });
    try {
      await renderer.init();
    } catch (error: unknown) {
      void renderer.dispose();
      throw error;
    }
    // three.js silently falls back to WebGL 2 when WebGPU fails to give a device.
    const drawn: QualityTier = 'isWebGPUBackend' in renderer.backend ? tier : 'simple';
    return new Engine(canvas, renderer, hooks, drawn);
  }

  /** Build every shader of the scene now, so the first sight of an effect does not stall a frame. */
  async prepare(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  start(): void {
    void this.renderer.setAnimationLoop((time) => {
      this.frame(time);
    });
  }

  dispose(): void {
    void this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    void this.renderer.dispose();
  }

  private frame(startedAt: number): void {
    this.hooks.update(this.clock.tick(startedAt));
    const before = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.clock.cost(startedAt, performance.now() - before);
  }

  private resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.watchPixelRatio();
  }

  /** A move to a screen with another scale changes the pixel ratio but not the canvas size. */
  private watchPixelRatio(): void {
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.pixelRatioQuery = window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
    this.pixelRatioQuery.addEventListener('change', this.onPixelRatioChange);
  }
}
