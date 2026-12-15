// Probe 030: the renderer and the frame loop of the page, in either tier, started the way the product starts
// it (`launch.ts`, `main.ts`): `full` is WebGPU with the HDR chain, MSAA and bloom; `simple` is WebGL 2 with
// FXAA, started as `webgl.ts` does for the phone over http. Nothing falls from one to the other by itself.

import { ACESFilmicToneMapping, Color, Scene, type Renderer } from 'three/webgpu';
import { FrameChain } from '../../src/engine/frame';
import { requestGpu, webGpuRenderer } from '../../src/engine/gpu';
import { EXPOSURE, SPACE_COLOUR, TIER_LOOK } from '../../src/engine/look';
import { gpuWaiter, medianFrameMs, type GpuWait } from '../../src/engine/meter';
import { requestWebGl, webGlRenderer } from '../../src/engine/webgl';
import { chainFor, type FrameChainKind, type QualityTier } from '../../src/game/quality';
import { OrbitCamera } from '../phone/orbit';
import type { Frame } from './builds';
import { BuildSky } from './sky';

export interface RigOptions {
  readonly tier: QualityTier;
  /** The device pixel ratio to draw for (the page's own, or the `?dpr=` override). */
  readonly dpr: number;
  /** Ask the card for timestamps (where it has them) when measuring; else a fence or the queue is used. */
  readonly timer: boolean;
  /** The calm lights of the route. */
  readonly calm: boolean;
}

/** What the tier's renderer needs the page to remember. */
interface Started {
  readonly renderer: Renderer;
  readonly kind: FrameChainKind;
  readonly device: GPUDevice | null;
  readonly gl: WebGL2RenderingContext | null;
}

async function startRenderer(canvas: HTMLCanvasElement, tier: QualityTier, timer: boolean): Promise<Started> {
  if (tier === 'full') {
    const gpu = await requestGpu('gpu' in navigator ? navigator.gpu : undefined);
    if (!gpu.ok) throw new Error(`WebGPU did not start: ${gpu.reason}`);
    const renderer = await webGpuRenderer(canvas, gpu.device, timer);
    return { renderer, kind: 'hdr', device: gpu.device, gl: null };
  }
  const grant = requestWebGl<WebGL2RenderingContext>(canvas);
  if (grant === null) throw new Error('No WebGL 2 context');
  const kind = chainFor(grant, { requested: null, development: false });
  const renderer = await webGlRenderer(canvas, grant, { chain: kind, timeGpu: timer });
  return { renderer, kind, device: null, gl: grant.context };
}

/** The cost of the frames of a build, ms. */
export interface BuildCost {
  readonly frames: number;
  readonly median: number;
  readonly p90: number;
  readonly max: number;
  readonly precision: string;
}

export class Rig {
  readonly orbit = new OrbitCamera();
  readonly viewport = { width: 1, height: 1 };
  private readonly scene = new Scene();
  private readonly chain: FrameChain;
  private readonly wait: GpuWait | null;
  private readonly observer: ResizeObserver;
  private lastAt: number | null = null;
  /** Called at the start of every frame with the seconds it advances: the page moves the build here. */
  onFrame: ((seconds: number) => void) | null = null;
  /** Called after every frame is drawn. */
  afterFrame: (() => void) | null = null;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly started: Started,
    readonly sky: BuildSky,
    readonly options: RigOptions,
  ) {
    const look = TIER_LOOK[options.tier];
    const { renderer, kind, device, gl } = started;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    this.scene.background = new Color(SPACE_COLOUR);
    this.scene.add(...sky.objects);
    this.chain = new FrameChain(renderer, this.scene, this.orbit.camera, look.msaaSamples, kind, look.bloom);
    this.wait = gpuWaiter(renderer, { timeGpu: options.timer, device, gl });
    this.observer = new ResizeObserver(() => {
      this.resize();
    });
    this.observer.observe(canvas);
    this.resize();
  }

  /** Start the renderer of `options.tier` and make the sky; `warm` is a frame that shows everything, to build the shaders. */
  static async create(canvas: HTMLCanvasElement, options: RigOptions, warm: Frame): Promise<Rig> {
    const started = await startRenderer(canvas, options.tier, options.timer);
    const sky = new BuildSky(TIER_LOOK[options.tier], options.calm);
    await sky.prepare(started.renderer, options.tier === 'full');
    const rig = new Rig(canvas, started, sky, options);
    sky.draw({ ...warm, gas: 0 }, -1);
    await started.renderer.compileAsync(rig.scene, rig.orbit.camera);
    rig.step(0);
    return rig;
  }

  get kind(): FrameChainKind {
    return this.started.kind;
  }

  /** The drawing buffer's size and the pixel ratio drawn at. */
  get sizes(): { buffer: string; ratio: number } {
    const { width, height } = this.canvas;
    return { buffer: `${String(width)}x${String(height)}`, ratio: this.ratio };
  }

  private get ratio(): number {
    return Math.min(this.options.dpr, TIER_LOOK[this.options.tier].maxPixelRatio);
  }

  /** Advance the page by `at` (ms on the page's clock) and draw one frame. */
  frame(at: number): void {
    const seconds = this.lastAt === null ? 0 : Math.min((at - this.lastAt) / 1000, 0.1);
    this.lastAt = at;
    this.step(seconds);
  }

  start(): void {
    void this.started.renderer.setAnimationLoop((time) => {
      this.frame(time);
    });
  }

  /** The median cost of `frames` frames of the scene as it stands, ms; null where the card cannot be waited for. */
  async cost(frames: number): Promise<{ ms: number; precision: string } | null> {
    const wait = this.wait;
    if (wait === null) return null;
    void this.started.renderer.setAnimationLoop(null);
    try {
      const ms = await medianFrameMs(
        frames,
        () => {
          this.step(1 / 60);
        },
        wait.wait,
      );
      return ms === null ? null : { ms, precision: wait.precision };
    } finally {
      this.start();
    }
  }

  /** Draw `frames` frames of 1/60 s back to back, each waited for; `begin` is called first (it restarts the build). */
  async buildCost(frames: number, begin: () => void): Promise<BuildCost | null> {
    const wait = this.wait;
    if (wait === null) return null;
    void this.started.renderer.setAnimationLoop(null);
    try {
      begin();
      const times: number[] = [];
      for (let i = 0; i < frames; i++) {
        const startedAt = performance.now();
        this.step(1 / 60);
        if (!(await wait.wait())) return null;
        times.push(performance.now() - startedAt);
      }
      times.sort((a, b) => a - b);
      const at = (share: number): number => times[Math.floor((times.length - 1) * share)] ?? 0;
      return { frames, median: at(0.5), p90: at(0.9), max: at(1), precision: wait.precision };
    } finally {
      this.start();
    }
  }

  /** Draw one frame advancing by `seconds`. */
  step(seconds: number): void {
    this.onFrame?.(seconds);
    this.orbit.update(seconds);
    this.sky.update(seconds, this.orbit.camera.position);
    this.chain.render();
    this.afterFrame?.();
  }

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    this.started.renderer.setPixelRatio(this.ratio);
    this.started.renderer.setSize(width, height, false);
    this.viewport.width = width;
    this.viewport.height = height;
    this.orbit.setAspect(width / height);
    this.sky.setHeight(height);
  }
}
