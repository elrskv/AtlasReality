// The renderer and the frame loop. The engine draws what the game state says; it owns every GPU object
// it creates and frees them in dispose() (frontend standard, section 4). The scene and its parts are
// `skyScene.ts`.

import { ACESFilmicToneMapping, MathUtils, PerspectiveCamera, type Renderer } from 'three/webgpu';
import type { Drawn, FrameCost, FrameStats } from '../../game/meter/frameStats';
import type { ScreenPoint } from '../../game/labels/labels';
import type { KnowledgeId } from '../../game/core/model';
import type { FrameChainKind, QualityTier } from '../../game/core/quality';
import type { Vec3 } from '../../game/core/vec';
import {
  drawnSize,
  layerReadout,
  layerSizes,
  type LayerReadout,
  type LayerSizes,
} from '../platform/canvasSize';
import { exposeFogDemo } from './debugFog';
import { FrameChain } from './frame';
import { releaseGpu } from '../platform/gpu';
import { EXPOSURE, FAR_PLANE, FIELD_OF_VIEW_DEG, NEAR_PLANE, TIER_LOOK } from '../core/look';
import type { FenceSource } from '../platform/glWait';
import { FrameClock, frameCost, gpuWaiter, type GpuWait } from '../meter/meter';
import { screenPoint } from './screenPoint';
import type { SkyReveal } from '../reveal/skyReveal';
import { SkyScene, type World } from './skyScene';

export type { World } from './skyScene';

export interface EngineHooks {
  /** Advance the game by `seconds`; called once per frame before drawing. */
  readonly update: (seconds: number) => void;
  /** A frame of the screen's loop begins at `at` (ms on the page's clock); not called for the meter's own frames. */
  readonly frameStarted: (at: number) => void;
  /** Averaged frame times, a few times a second. */
  readonly reportFrame: (stats: FrameStats) => void;
  /** The simple tier lost its WebGL context: the loop has stopped for good; called once (clarification 12). */
  readonly lost: () => void;
}

export interface EngineOptions {
  readonly tier: QualityTier;
  /** The started renderer: on WebGPU for `full` (gpu.ts), on WebGL 2 for `simple` (webgl.ts). */
  readonly renderer: Renderer;
  /** The WebGPU device the client got itself (gpu.ts); the `simple` tier has none. */
  readonly device: GPUDevice | null;
  /**
   * The renderer was made with timestamp queries (WebGPU's, or WebGL 2's where the context has them): the
   * meter's measurement waits for the video card with them.
   */
  readonly timeGpu: boolean;
  /** The frame chain the renderer was made for (`webGlRenderer`); `hdr` for `full`. */
  readonly chain: FrameChainKind;
  /** The simple tier's WebGL 2 context: without time queries the meter waits on a fence in it (T51). */
  readonly gl: FenceSource | null;
}

export class Engine {
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, NEAR_PLANE, FAR_PLANE);
  private readonly resizeObserver: ResizeObserver;
  private readonly clock: FrameClock;
  private readonly chain: FrameChain;
  private readonly sky: SkyScene;
  private afterFrame: (() => void) | null = null;
  /** The canvas's size in CSS pixels, kept by `resize`: read every frame by the labels. */
  readonly viewport = { width: 1, height: 1 };
  /** The layers' buffers as `resize` last set them. */
  private sizes: LayerSizes = { front: { ratio: 1, width: 1, height: 1 }, back: null };
  private pixelRatioQuery: MediaQueryList | null = null;
  private disposed = false;
  /** The simple tier's WebGL context was lost: nothing is drawn again on this page. */
  private deviceLost = false;
  private readonly onPixelRatioChange = (): void => {
    this.resize();
  };

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: Renderer,
    private readonly hooks: EngineHooks,
    /** The tier drawn: `full` on WebGPU, `simple` on WebGL 2. */
    readonly tier: QualityTier,
    /** How the meter waits for the video card; `null` where it cannot. */
    private readonly gpuWait: GpuWait | null,
    /** The device the client asked for itself; three.js does not destroy a device handed to it. */
    private readonly device: GPUDevice | null,
    /** The frame chain: `hdr`, or `rgba8` on a WebGL 2 context without float colour targets. */
    chain: FrameChainKind,
  ) {
    const look = TIER_LOOK[tier];
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    this.sky = new SkyScene(look, this.camera, chain);
    exposeFogDemo(this.sky.reveal, () => this.sky.currentWorld, window.location.search);
    this.chain = new FrameChain(renderer, this.sky.scene, this.camera, look.msaaSamples, chain, look.bloom);
    this.clock = new FrameClock(hooks.reportFrame);
    // On WebGL 2 a lost context does not come back as it was: the loop stops and the page offers a reload
    // (plan F001 1.2, «Потеря видеокарты»). The full tier keeps three.js's own handler and freezes, as in 1.1.
    if (tier === 'simple') {
      renderer.onDeviceLost = () => {
        this.loseDevice();
      };
    }
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  /**
   * The engine over the renderer `launch.ts` started for `options.tier` (ADR 0006, addendum 2): the engine
   * owns it from here and frees it, and the device, in dispose(). When the engine cannot be built, they are
   * freed here.
   */
  static create(canvas: HTMLCanvasElement, options: EngineOptions, hooks: EngineHooks): Engine {
    const { tier, renderer, device, chain } = options;
    const gpuWait = gpuWaiter(renderer, options);
    try {
      return new Engine(canvas, renderer, hooks, tier, gpuWait, device, chain);
    } catch (error: unknown) {
      releaseGpu(renderer, device);
      throw error;
    }
  }

  /**
   * Make the nebula's volume, then build every shader now, so the first sight of an effect does not stall
   * a frame: the scene's materials, then one frame through the whole chain for the post-processing passes.
   */
  async prepare(): Promise<void> {
    await this.sky.prepare(this.renderer, this.tier === 'full');
    await this.sky.compile(this.renderer);
    this.sky.renderBack(this.renderer);
    this.chain.render();
    this.sky.built();
  }

  /** Draw `world` from now on. */
  show(world: World): void {
    this.sky.show(world);
  }

  /**
   * The answer's fog and the moments its stars and threads come out of it (spec F001 1.4, clarification 27):
   * `showFog`, `hideFog`, `schedule`, `clear` and the sky's `now` (`skyReveal.ts`).
   */
  get reveal(): SkyReveal {
    return this.sky.reveal;
  }

  /** The knowledge whose star is under `x`, `y` (CSS pixels from the canvas's top left), or `null`. */
  pick(x: number, y: number): KnowledgeId | null {
    return this.sky.pick({ width: this.canvas.clientWidth, height: this.canvas.clientHeight }, x, y);
  }

  /**
   * Write where `position` lands on the screen (CSS pixels from the canvas's top left) into `into`;
   * `false` where it is behind the eye. Allocates nothing: the windows call it every frame.
   */
  project(position: Vec3, into: ScreenPoint): boolean {
    if (!screenPoint(this.camera, this.viewport, position, into)) return false;
    // The star in close-up is drawn larger than its instance: its label stands below the drawn ball.
    into.radius = this.sky.closeUpRadius(position, into.scale);
    return true;
  }

  /** Call `callback` after every frame is drawn, once the camera stands where the frame was drawn from. */
  onFrame(callback: () => void): void {
    this.afterFrame = callback;
  }

  /**
   * Draw `frames` frames back to back with the animation loop paused, each through the same step as the
   * game loop (the game's update and the draw), until the video card has finished it; return the median,
   * ms. It stays true in a hidden tab, where the loop barely runs. The wait is `gpuWaiter`'s: the frame's
   * timestamp queries, the WebGPU queue's «work done», or on WebGL 2 without time queries a fence (rough);
   * `null` where there is none.
   */
  async measureFrame(frames: number): Promise<FrameCost | null> {
    const gpuWait = this.gpuWait;
    if (gpuWait === null) return null;
    void this.renderer.setAnimationLoop(null);
    const nebula = this.sky.nebula;
    try {
      const draw = (): void => {
        this.step(performance.now());
      };
      const relight = {
        force: (on: boolean) => (nebula.forceRelight = on),
        active: () => nebula.relightable,
      };
      const times = await frameCost(frames, draw, gpuWait.wait, relight);
      return times === null ? null : { ...times, precision: gpuWait.precision };
    } finally {
      if (!this.disposed && !this.deviceLost) this.start();
    }
  }

  /**
   * The buffer size and the pixel density of each layer drawn (the stars' and the gas's in the simple tier, one
   * frame in the full): the readout the meter's panel shows under `?debug` (spec F001 1.4, criterion 10).
   */
  get layers(): readonly LayerReadout[] {
    return layerReadout(this.sizes);
  }

  /** What is drawn now, in numbers, for the meter. */
  get drawn(): Drawn {
    const look = TIER_LOOK[this.tier];
    return {
      stars: this.sky.starCount,
      rayMarchSteps: look.nebulaSteps,
      nebulaVoxels: look.nebulaVoxels,
      lightVoxels: this.sky.nebula.lightVoxels,
    };
  }

  /** Switch the light of the star the author stands at, for comparing pictures (the meter's switch). */
  setLight(on: boolean): void {
    this.sky.setLight(on);
  }

  start(): void {
    if (this.deviceLost) return;
    void this.renderer.setAnimationLoop((time) => {
      this.frame(time);
    });
  }

  /** The context is gone: all is freed, the renderer too, whose own loop outlives `setAnimationLoop(null)`. */
  private loseDevice(): void {
    if (this.deviceLost) return;
    this.deviceLost = true;
    this.dispose();
    this.hooks.lost();
  }

  dispose(): void {
    // Once: a lost context frees the engine itself, and a start failing after it frees it again.
    if (this.disposed) return;
    this.disposed = true;
    void this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.sky.dispose();
    this.chain.dispose();
    releaseGpu(this.renderer, this.device);
  }

  private frame(startedAt: number): void {
    this.hooks.frameStarted(startedAt);
    this.step(startedAt);
  }

  /** One step of the game loop: advance the game, follow it, draw. */
  private step(startedAt: number): void {
    const seconds = this.clock.tick(startedAt);
    this.hooks.update(seconds);
    this.sky.follow(seconds, this.renderer);
    this.sky.advance(seconds);
    const before = performance.now();
    this.sky.renderBack(this.renderer);
    this.chain.render();
    this.clock.cost(startedAt, performance.now() - before);
    this.afterFrame?.();
  }

  /** The screen's width over its height. */
  get aspect(): number {
    return this.camera.aspect;
  }

  private resize(): void {
    const size = drawnSize(this.canvas.clientWidth, this.canvas.clientHeight);
    if (size === null) return;
    const { width, height } = size;
    const sizes = layerSizes(width, height, window.devicePixelRatio, TIER_LOOK[this.tier]);
    this.sizes = sizes;
    this.renderer.setPixelRatio(sizes.front.ratio);
    this.renderer.setSize(width, height, false);
    if (sizes.back !== null) this.sky.setBackSize(sizes.back.width, sizes.back.height);
    this.viewport.width = width;
    this.viewport.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const fov = MathUtils.degToRad(FIELD_OF_VIEW_DEG);
    this.sky.setPixelAngle(fov / height, (2 * Math.tan(fov / 2)) / height);
    this.watchPixelRatio();
  }

  /** A move to a screen with another scale changes the pixel ratio but not the canvas size. */
  private watchPixelRatio(): void {
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.pixelRatioQuery = window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
    this.pixelRatioQuery.addEventListener('change', this.onPixelRatioChange);
  }
}
