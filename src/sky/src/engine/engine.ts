// The renderer, the scene and the frame loop. The engine draws what the game state says; it owns every
// GPU object it creates and frees them in dispose() (frontend standard, section 4).

import {
  ACESFilmicToneMapping,
  Color,
  MathUtils,
  PerspectiveCamera,
  Scene,
  TimestampQuery,
  WebGPURenderer,
} from 'three/webgpu';
import type { FrameStats } from '../game/frameStats';
import type { SkyLayout, View } from '../game/layout';
import type { QualityTier } from '../game/quality';
import { Backdrop } from './backdrop';
import { FrameChain } from './frame';
import { KnowledgeStars } from './knowledgeStars';
import {
  EXPOSURE,
  FAR_PLANE,
  FIELD_OF_VIEW_DEG,
  MAX_PIXEL_RATIO,
  NEAR_PLANE,
  SPACE_COLOUR,
  TIER_LOOK,
} from './look';
import { FrameClock } from './meter';
import { Nebula } from './nebula';
import { Threads } from './threads';

/** The batch of the author's sky: constellations and visited stars. */
const SKY_BATCH = 'sky';

export interface EngineHooks {
  /** Advance the game by `seconds`; called once per frame before drawing. */
  readonly update: (seconds: number) => void;
  /** Averaged frame times, a few times a second. */
  readonly reportFrame: (stats: FrameStats) => void;
}

export interface EngineOptions {
  readonly tier: QualityTier;
  /** Turn on timestamp queries: the meter's measurement (`?meter`) waits for the video card with them. */
  readonly timeGpu: boolean;
}

export class Engine {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, NEAR_PLANE, FAR_PLANE);
  private readonly resizeObserver: ResizeObserver;
  private readonly clock: FrameClock;
  private readonly chain: FrameChain;
  private readonly backdrop: Backdrop;
  private readonly stars: KnowledgeStars;
  private readonly nebula: Nebula;
  private readonly threads = new Threads();
  private pixelRatioQuery: MediaQueryList | null = null;
  private disposed = false;
  private readonly onPixelRatioChange = (): void => {
    this.resize();
  };

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: WebGPURenderer,
    private readonly hooks: EngineHooks,
    /** The tier actually drawn: `full` asked for on a device that refuses WebGPU falls back to `simple`. */
    readonly tier: QualityTier,
    private readonly timeGpu: boolean,
  ) {
    const look = TIER_LOOK[tier];
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    this.scene.background = new Color(SPACE_COLOUR);
    this.backdrop = new Backdrop(look.backdropStars);
    this.stars = new KnowledgeStars(look.starSegments);
    this.nebula = new Nebula(look);
    this.scene.add(this.backdrop.object, this.nebula.object, this.threads.object, this.stars.object);
    this.chain = new FrameChain(renderer, this.scene, this.camera, look.msaaSamples);
    this.clock = new FrameClock(hooks.reportFrame);
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  /** Create the renderer on `canvas`. The `simple` tier forces WebGL 2 even where WebGPU exists. */
  static async create(
    canvas: HTMLCanvasElement,
    options: EngineOptions,
    hooks: EngineHooks,
  ): Promise<Engine> {
    const { tier, timeGpu } = options;
    const renderer = new WebGPURenderer({
      canvas,
      antialias: false,
      forceWebGL: tier === 'simple',
      trackTimestamp: timeGpu,
    });
    try {
      await renderer.init();
    } catch (error: unknown) {
      void renderer.dispose();
      throw error;
    }
    // three.js silently falls back to WebGL 2 when WebGPU fails to give a device.
    const drawn: QualityTier = 'isWebGPUBackend' in renderer.backend ? tier : 'simple';
    return new Engine(canvas, renderer, hooks, drawn, timeGpu);
  }

  /**
   * Make the nebula's volume, then build every shader now, so the first sight of an effect does not stall
   * a frame: the scene's materials, then one frame through the whole chain for the post-processing passes.
   */
  async prepare(): Promise<void> {
    await this.nebula.prepare(this.renderer, this.tier === 'full');
    await this.renderer.compileAsync(this.scene, this.camera);
    this.chain.render();
  }

  /** Show the author's sky: its stars and route threads, as one batch. */
  showSky(layout: SkyLayout): void {
    this.stars.setBatch(SKY_BATCH, layout.stars);
    this.threads.setBatch(SKY_BATCH, layout.threads);
  }

  /** Look from `view.eye` at `view.target`. */
  setView(view: View): void {
    this.camera.position.set(...view.eye);
    this.camera.lookAt(...view.target);
  }

  /**
   * Draw `frames` frames back to back with the animation loop paused, each until its results are back
   * from the video card, and return the median, ms. It holds the frame's work on the video card plus
   * reading the results back, so it is a little above the true cost; it stays true in a hidden tab, where
   * the loop barely runs. Reading back the frame's timestamp queries is the wait; `null` where the
   * browser has none.
   */
  async measureFrame(frames: number): Promise<number | null> {
    if (!this.timeGpu) return null;
    void this.renderer.setAnimationLoop(null);
    try {
      const times: number[] = [];
      for (let i = 0; i < frames; i++) {
        const startedAt = performance.now();
        this.chain.render();
        const waited = await this.renderer.resolveTimestampsAsync(TimestampQuery.RENDER);
        if (waited === undefined) return null;
        times.push(performance.now() - startedAt);
      }
      times.sort((a, b) => a - b);
      return times[Math.floor(times.length / 2)] ?? null;
    } finally {
      if (!this.disposed) this.start();
    }
  }

  start(): void {
    void this.renderer.setAnimationLoop((time) => {
      this.frame(time);
    });
  }

  dispose(): void {
    this.disposed = true;
    void this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.backdrop.dispose();
    this.stars.dispose();
    this.nebula.dispose();
    this.threads.dispose();
    this.chain.dispose();
    void this.renderer.dispose();
  }

  private frame(startedAt: number): void {
    const seconds = this.clock.tick(startedAt);
    this.hooks.update(seconds);
    this.backdrop.update(seconds, this.camera.position);
    this.stars.update(seconds);
    this.nebula.update(seconds);
    const before = performance.now();
    this.chain.render();
    this.clock.cost(startedAt, performance.now() - before);
  }

  private resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.backdrop.setPixelAngle(MathUtils.degToRad(FIELD_OF_VIEW_DEG) / height);
    this.watchPixelRatio();
  }

  /** A move to a screen with another scale changes the pixel ratio but not the canvas size. */
  private watchPixelRatio(): void {
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.pixelRatioQuery = window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
    this.pixelRatioQuery.addEventListener('change', this.onPixelRatioChange);
  }
}
