// The renderer, the scene and the frame loop. The engine draws what the game state says; it owns every
// GPU object it creates and frees them in dispose() (frontend standard, section 4).

import {
  ACESFilmicToneMapping,
  Color,
  MathUtils,
  PerspectiveCamera,
  Scene,
  type Renderer,
} from 'three/webgpu';
import type { MutableVec } from '../game/camera';
import type { Drawn, FrameCost, FrameStats } from '../game/frameStats';
import type { ScreenPoint } from '../game/labels';
import type { LinkGlow } from '../game/linkGlow';
import type { CardLoaders } from '../game/loaderPose';
import type { LinkSet } from '../game/linkSet';
import type { KnowledgeId } from '../game/model';
import type { FrameChainKind, QualityTier } from '../game/quality';
import type { StarStore } from '../game/stars';
import type { Vec3 } from '../game/vec';
import { Backdrop } from './backdrop';
import { drawnSize } from './canvasSize';
import { FrameChain } from './frame';
import { releaseGpu } from './gpu';
import { HeroStar } from './heroStar';
import { KnowledgeStars, starRadius } from './knowledgeStars';
import { EXPOSURE, FAR_PLANE, FIELD_OF_VIEW_DEG, NEAR_PLANE, SPACE_COLOUR, TIER_LOOK } from './look';
import type { FenceSource } from './glWait';
import { FrameClock, frameCost, gpuWaiter, type GpuWait } from './meter';
import { Nebula } from './nebula';
import { Picker, type PickTarget } from './pick';
import { RevealBook } from './reveal';
import { Ribbons } from './ribbons';
import { screenPoint } from './screenPoint';
import { Traveller } from './traveller';
import { Writings } from './writings';

/** What the engine draws, as the game keeps it; read every frame, never written. */
export interface World {
  readonly stars: StarStore;
  /** Where the eye stands and what it looks at. */
  readonly eye: MutableVec;
  readonly target: MutableVec;
  /** The spark of the traveller and whether it is shown. */
  readonly traveller: MutableVec;
  readonly travellerShown: () => boolean;
  /** The knowledge whose star the author stands at, or `null`: it is drawn in close-up. */
  readonly standing: () => KnowledgeId | null;
  /** The links on the sky (a new object whenever they change) and the light of the way under the cursor. */
  readonly links: () => LinkSet;
  readonly glow: LinkGlow;
  /** The cards being written: each gets its ring, its strain and its burst (spec F002). */
  readonly loaders?: CardLoaders;
  /** The turn of the ways after a card changed them (spec F002): their visibility and the share of their length drawn. */
  readonly waysTurn?: { readonly alpha: number; readonly grow: number };
}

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
  private readonly scene = new Scene();
  private readonly reveals = new RevealBook();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, NEAR_PLANE, FAR_PLANE);
  private readonly resizeObserver: ResizeObserver;
  private readonly clock: FrameClock;
  private readonly chain: FrameChain;
  private readonly backdrop: Backdrop;
  private readonly stars: KnowledgeStars;
  private readonly nebula: Nebula;
  private readonly hero: HeroStar;
  private readonly ribbons: Ribbons;
  private readonly traveller = new Traveller();
  private readonly writings = new Writings();
  private readonly picker = new Picker();
  private world: World | null = null;
  /** The revision of the star store last drawn; `-1` — nothing drawn yet. */
  private drawnRevision = -1;
  private targets: readonly PickTarget[] = [];
  private afterFrame: (() => void) | null = null;
  /** The canvas's size in CSS pixels, kept by `resize`: read every frame by the labels. */
  readonly viewport = { width: 1, height: 1 };
  private pixelRatioQuery: MediaQueryList | null = null;
  private disposed = false;
  /** The simple tier's WebGL context was lost: nothing is drawn again on this page. */
  private deviceLost = false;
  private lightOn = true;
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
    this.scene.background = new Color(SPACE_COLOUR);
    this.backdrop = new Backdrop(look.backdropStars);
    this.stars = new KnowledgeStars(look.starSegments, this.reveals);
    this.nebula = new Nebula(look);
    this.hero = new HeroStar(look.heroSegments, this.reveals);
    this.ribbons = new Ribbons(look.linkDashes);
    this.scene.add(
      this.hero.object,
      this.backdrop.object,
      this.nebula.object,
      this.ribbons.object,
      this.stars.object,
      this.writings.ring.object,
      this.traveller.object,
    );
    this.chain = new FrameChain(renderer, this.scene, this.camera, look.msaaSamples, chain, look.bloom);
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
    await this.nebula.prepare(this.renderer, this.tier === 'full');
    await this.renderer.compileAsync(this.scene, this.camera);
    this.chain.render();
    this.writings.ring.release(); // its shader was built above on one empty instance
  }

  /** Draw `world` from now on. */
  show(world: World): void {
    this.world = world;
    this.drawnRevision = -1;
  }

  /** The knowledge whose star is under `x`, `y` (CSS pixels from the canvas's top left), or `null`. */
  pick(x: number, y: number): KnowledgeId | null {
    const screen = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    // The star in close-up is hit where it is drawn, not where its instance is.
    const standing = this.world?.standing() ?? null;
    const grown = this.hero.radius;
    const targets = this.targets.map((t) =>
      t.star.id === standing ? { star: t.star, radius: Math.max(t.radius, grown) } : t,
    );
    return this.picker.pick(targets, this.camera, screen, x, y);
  }

  /**
   * Write where `position` lands on the screen (CSS pixels from the canvas's top left) into `into`;
   * `false` where it is behind the eye. Allocates nothing: the windows call it every frame.
   */
  project(position: Vec3, into: ScreenPoint): boolean {
    if (!screenPoint(this.camera, this.viewport, position, into)) return false;
    // The star in close-up is drawn larger than its instance: its label stands below the drawn ball.
    const hero = this.hero.object.position;
    const atHero =
      this.hero.radius > 0 && hero.x === position[0] && hero.y === position[1] && hero.z === position[2];
    into.radius = atHero ? this.hero.radius * into.scale : 0;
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
    const nebula = this.nebula;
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

  /** What is drawn now, in numbers, for the meter. */
  get drawn(): Drawn {
    const look = TIER_LOOK[this.tier];
    return {
      stars: this.targets.length,
      rayMarchSteps: look.nebulaSteps,
      nebulaVoxels: look.nebulaVoxels,
      lightVoxels: this.nebula.lightVoxels,
    };
  }

  /** Switch the light of the star the author stands at, for comparing pictures (the meter's switch). */
  setLight(on: boolean): void {
    this.lightOn = on;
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
    this.backdrop.dispose();
    this.stars.dispose();
    this.nebula.dispose();
    this.hero.dispose();
    this.ribbons.dispose();
    this.traveller.dispose();
    this.writings.dispose();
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
    this.follow(seconds);
    this.backdrop.update(seconds, this.camera.position);
    this.stars.update(seconds);
    this.nebula.update(seconds);
    const before = performance.now();
    this.chain.render();
    this.clock.cost(startedAt, performance.now() - before);
    this.afterFrame?.();
  }

  /** The screen's width over its height. */
  get aspect(): number {
    return this.camera.aspect;
  }

  /** The star the author stands at lights the gas (its light volume recomputed when due) and the stars near it. */
  private shine(strength: number): void {
    this.nebula.light(this.hero.lightPosition, this.hero.lightColour, strength);
    this.nebula.frame(this.renderer);
    this.stars.light(this.hero.lightPosition, this.hero.lightColour, strength);
  }

  /** Take the camera, the traveller and — when the sky changed — the stars and threads from the world. */
  private follow(seconds: number): void {
    this.reveals.now += seconds;
    const world = this.world;
    if (world === null) return;
    this.camera.position.set(world.eye.x, world.eye.y, world.eye.z);
    this.camera.lookAt(world.target.x, world.target.y, world.target.z);
    this.camera.updateMatrixWorld();
    const standing = world.standing();
    const star = standing === null ? null : (world.stars.get(standing) ?? null);
    this.hero.update(seconds, star, world.eye, this.camera.aspect, this.targets);
    const revision = world.stars.revision.peek();
    if (revision !== this.drawnRevision) {
      this.drawnRevision = revision;
      const stars = world.stars.all();
      this.stars.show(stars);
      this.writings.rewritten();
      this.targets = stars.map((each) => ({ star: each, radius: starRadius(each.generality) }));
    }
    this.writings.update(world, Date.now(), this.stars, this.hero); // the game's clock: presses survive a reload
    this.shine(this.lightOn ? this.hero.lightStrength : 0);
    this.traveller.update(
      seconds,
      world.traveller,
      world.travellerShown(),
      this.camera.position,
      this.hero.radius,
    );
    this.ribbons.show(world.links());
    this.ribbons.update(seconds, world.glow, world.waysTurn);
  }

  private resize(): void {
    const size = drawnSize(this.canvas.clientWidth, this.canvas.clientHeight);
    if (size === null) return;
    const { width, height } = size;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, TIER_LOOK[this.tier].maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this.viewport.width = width;
    this.viewport.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.backdrop.setPixelAngle(MathUtils.degToRad(FIELD_OF_VIEW_DEG) / height);
    this.ribbons.setPixelAngle((2 * Math.tan(MathUtils.degToRad(FIELD_OF_VIEW_DEG) / 2)) / height);
    this.watchPixelRatio();
  }

  /** A move to a screen with another scale changes the pixel ratio but not the canvas size. */
  private watchPixelRatio(): void {
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.pixelRatioQuery = window.matchMedia(`(resolution: ${String(window.devicePixelRatio)}dppx)`);
    this.pixelRatioQuery.addEventListener('change', this.onPixelRatioChange);
  }
}
