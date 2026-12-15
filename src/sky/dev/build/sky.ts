// Probe 030: the sky of the page, made of the product's own modules (the look of the tier it draws in), and
// what a frame of the build does to it: the stars and links it lists, the traveller, the gas of variant D.

import { MathUtils, Vector3, type Object3D, type Renderer } from 'three/webgpu';
import { Backdrop } from '../../src/engine/backdrop';
import { KnowledgeStars } from '../../src/engine/knowledgeStars';
import { FIELD_OF_VIEW_DEG, type TierLook } from '../../src/engine/look';
import { Nebula } from '../../src/engine/nebula';
import { RevealBook } from '../../src/engine/reveal';
import { Ribbons } from '../../src/engine/ribbons';
import { Traveller } from '../../src/engine/traveller';
import { LinkGlow } from '../../src/game/linkGlow';
import type { Frame } from './builds';
import { CalmRoute } from './calm';
import { Gas } from './gas';
import { linksOf, starsOf } from './shapes';

export class BuildSky {
  private readonly backdrop: Backdrop;
  private readonly nebula: Nebula;
  private readonly ribbons: Ribbons;
  private readonly glow = new LinkGlow();
  private readonly book = new RevealBook();
  private readonly stars: KnowledgeStars;
  private readonly traveller = new Traveller();
  private readonly gas = new Gas();
  private readonly calm: CalmRoute | null;
  private readonly travellerAt = new Vector3();
  private travellerShown = false;
  private drawn: Frame | null = null;
  private drawnRun = -1;

  /** `calm` replaces the route's running lights with the probe's calmer ones. */
  constructor(look: TierLook, calm: boolean) {
    this.backdrop = new Backdrop(look.backdropStars);
    this.nebula = new Nebula(look);
    this.ribbons = new Ribbons(look.linkDashes);
    this.stars = new KnowledgeStars(look.starSegments, this.book);
    this.calm = calm ? new CalmRoute(this.ribbons.object) : null;
  }

  /** What the page puts into its scene. */
  get objects(): readonly Object3D[] {
    return [
      this.backdrop.object,
      this.nebula.object,
      this.ribbons.object,
      this.stars.object,
      this.traveller.object,
      this.gas.object,
    ];
  }

  /** Make the gas of the nebula: on the GPU in the full tier, on the processor in the simple one. */
  async prepare(renderer: Renderer, gpu: boolean): Promise<void> {
    await this.nebula.prepare(renderer, gpu);
  }

  /** The screen is `height` CSS pixels high: sizes in pixels become sizes on the sky. */
  setHeight(height: number): void {
    const fov = MathUtils.degToRad(FIELD_OF_VIEW_DEG);
    this.backdrop.setPixelAngle(fov / height);
    const angle = (2 * Math.tan(fov / 2)) / height;
    this.ribbons.setPixelAngle(angle);
    this.calm?.setPixelAngle(angle);
  }

  /** Put `frame` of run number `run` on the sky; what the frame says twice is done once. */
  draw(frame: Frame, run: number): void {
    this.gas.show(frame.gas);
    this.travellerShown = frame.traveller !== null;
    if (frame.traveller !== null) this.travellerAt.set(...frame.traveller);
    if (frame === this.drawn && run === this.drawnRun) return;
    this.drawn = frame;
    this.drawnRun = run;
    this.stars.show(starsOf(frame, run));
    this.ribbons.show(linksOf(frame, run));
  }

  /** Advance every motion by `seconds`; `eye` is where the camera stands. */
  update(seconds: number, eye: Vector3): void {
    this.book.now += seconds;
    this.backdrop.update(seconds, eye);
    this.stars.update(seconds);
    this.nebula.update(seconds);
    this.glow.advance(seconds);
    this.ribbons.update(seconds, this.glow);
    this.calm?.update(seconds);
    this.gas.update(seconds);
    this.traveller.update(seconds, this.travellerAt, this.travellerShown, eye);
  }

  dispose(): void {
    this.backdrop.dispose();
    this.stars.dispose();
    this.nebula.dispose();
    this.ribbons.dispose();
    this.traveller.dispose();
    this.gas.dispose();
    this.calm?.dispose();
  }
}
