// The sky's scene and its parts (the backdrop, the nebula, the stars, the star in close-up, the threads,
// the spark and the writing rings): it takes what the game's world says and lays it on them, once a frame.
// The renderer, the loop and the size stay in `engine.ts`. It frees every GPU object it made in dispose().

import { Color, type PerspectiveCamera, Scene, type Renderer } from 'three/webgpu';
import type { MutableVec } from '../../game/camera/camera';
import type { LinkGlow } from '../../game/sky/linkGlow';
import type { CardLoaders } from '../../game/card/loaderPose';
import type { LinkSet } from '../../game/sky/linkSet';
import type { KnowledgeId } from '../../game/core/model';
import type { FrameChainKind } from '../../game/core/quality';
import type { StarStore } from '../../game/sky/stars';
import type { Vec3 } from '../../game/core/vec';
import { Backdrop } from '../nebula/backdrop';
import { BackLayer } from './backLayer';
import { HeroStar } from '../stars/heroStar';
import { KnowledgeStars, starRadius } from '../stars/knowledgeStars';
import { SPACE_COLOUR, type TierLook } from '../core/look';
import { LitMemory, NO_LIT } from '../stars/litSet';
import { Nebula } from '../nebula/nebula';
import { Picker, type PickTarget } from '../stars/pick';
import { RevealBook } from '../core/ignition';
import { Ribbons } from '../links/ribbons';
import { SkyReveal } from '../reveal/skyReveal';
import { Traveller } from '../stars/traveller';
import { Writings } from '../card/writings';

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
  /**
   * The knowledges whose stars burn in full brightness, the neighbours of the star shown (F002 1.2); none by
   * default. A new set for every change: a set changed in place is not seen.
   */
  readonly lit?: () => ReadonlySet<KnowledgeId>;
}

export class SkyScene {
  readonly scene = new Scene();
  readonly nebula: Nebula;
  /** The answer's fog and the moments its stars and threads come out of it (the director's door). */
  readonly reveal: SkyReveal;
  private readonly reveals = new RevealBook();
  private readonly backdrop: Backdrop;
  /** The simple tier's layer of gas and backdrop at a lower density; `null` in the full tier. */
  private readonly back: BackLayer | null;
  private readonly stars: KnowledgeStars;
  private readonly hero: HeroStar;
  private readonly ribbons: Ribbons;
  private readonly traveller = new Traveller();
  private readonly writings = new Writings();
  private readonly picker = new Picker();
  private world: World | null = null;
  /** The revision of the star store last drawn; `-1` — nothing drawn yet. */
  private drawnRevision = -1;
  /** The revision of the emergence moments last drawn: the stars and threads are written again when it moves. */
  private drawnEmergence = -1;
  /** The lit set last drawn: the stars are written again when its members change, not every frame. */
  private readonly drawnLit = new LitMemory();
  private targets: readonly PickTarget[] = [];
  private lightOn = true;

  constructor(
    look: TierLook,
    private readonly camera: PerspectiveCamera,
    chain: FrameChainKind = 'hdr',
  ) {
    this.backdrop = new Backdrop(look.backdropStars);
    this.reveal = new SkyReveal(look.fogSteps);
    this.stars = new KnowledgeStars(look.starSegments, this.reveals, look.starBody, this.reveal.emergence);
    this.nebula = new Nebula(look);
    this.hero = new HeroStar(look.heroSegments, this.reveals, look.starBody);
    this.ribbons = new Ribbons(look.linkDashes);
    this.back = look.layered ? new BackLayer(chain) : null;
    // The gas, the fog and the backdrop go behind: in a layer of their own at a lower density, or in the one scene.
    const behind = [this.backdrop.object, this.nebula.object, this.reveal.fog.object];
    if (this.back === null) {
      this.scene.background = new Color(SPACE_COLOUR);
      this.scene.add(...behind);
    } else {
      this.back.scene.add(...behind);
      this.scene.add(this.back.quad);
    }
    this.scene.add(
      this.hero.object,
      this.ribbons.object,
      this.stars.object,
      this.writings.ring.object,
      this.traveller.object,
    );
  }

  /** Make the nebula's volume: on the GPU when `gpu`; the answer's fog takes its noise from it. */
  async prepare(renderer: Renderer, gpu: boolean): Promise<void> {
    await this.nebula.prepare(renderer, gpu);
    const volume = this.nebula.gasVolume;
    if (volume !== null) this.reveal.fog.attach(volume);
  }

  /** Build the shaders of both scenes now, the back layer's too, and the fog's, which is hidden until it is needed. */
  async compile(renderer: Renderer): Promise<void> {
    this.reveal.fog.warm(true);
    try {
      await renderer.compileAsync(this.scene, this.camera);
      if (this.back !== null) await renderer.compileAsync(this.back.scene, this.camera);
    } finally {
      this.reveal.fog.warm(false);
    }
  }

  /** The world drawn now, or `null` before the first `show`: the debug hooks read the eye and the stars from it. */
  get currentWorld(): World | null {
    return this.world;
  }

  /** Draw the back layer into its target; the frame chain's pass then shows it. Nothing without a back layer. */
  renderBack(renderer: Renderer): void {
    this.back?.render(renderer, this.camera);
  }

  /** The size of the back layer's target, pixels, set when the screen's size or density changes. */
  setBackSize(width: number, height: number): void {
    this.back?.setSize(width, height);
  }

  /** The scene's shaders are built: the writing ring's one empty instance is not needed any more. */
  built(): void {
    this.writings.ring.release();
  }

  /** Draw `world` from now on. */
  show(world: World): void {
    this.world = world;
    this.drawnRevision = -1;
    this.drawnEmergence = -1;
    this.drawnLit.forget();
  }

  /** The number of stars drawn. */
  get starCount(): number {
    return this.targets.length;
  }

  /** Switch the light of the star the author stands at, for comparing pictures (the meter's switch). */
  setLight(on: boolean): void {
    this.lightOn = on;
  }

  /** The knowledge whose star is under `x`, `y` (CSS pixels from the canvas's top left), or `null`. */
  pick(screen: { width: number; height: number }, x: number, y: number): KnowledgeId | null {
    // The star in close-up is hit where it is drawn, not where its instance is.
    const standing = this.world?.standing() ?? null;
    const grown = this.hero.radius;
    const targets = this.targets.map((t) =>
      t.star.id === standing ? { star: t.star, radius: Math.max(t.radius, grown) } : t,
    );
    return this.picker.pick(targets, this.camera, screen, x, y);
  }

  /**
   * The radius, in pixels, the star in close-up is drawn with when `position` is its place; 0 for any
   * other point: its label stands below the drawn ball, not below its instance.
   */
  closeUpRadius(position: Vec3, scale: number): number {
    const hero = this.hero.object.position;
    const atHero =
      this.hero.radius > 0 && hero.x === position[0] && hero.y === position[1] && hero.z === position[2];
    return atHero ? this.hero.radius * scale : 0;
  }

  /** The size of one screen pixel, as an angle and at one unit's distance: the thin parts keep their width. */
  setPixelAngle(angle: number, unit: number): void {
    this.backdrop.setPixelAngle(angle);
    this.ribbons.setPixelAngle(unit);
  }

  /** Move the parts that run on their own: the sky's clock ticks on. */
  advance(seconds: number): void {
    this.backdrop.update(seconds, this.camera.position);
    this.stars.update(seconds);
    this.nebula.update(seconds);
  }

  /** Take the camera, the traveller and — when the sky changed — the stars and threads from the world. */
  follow(seconds: number, renderer: Renderer): void {
    this.reveals.now += seconds;
    this.reveal.advance(seconds);
    const world = this.world;
    if (world === null) return;
    this.camera.position.set(world.eye.x, world.eye.y, world.eye.z);
    this.camera.lookAt(world.target.x, world.target.y, world.target.z);
    this.camera.updateMatrixWorld();
    const standing = world.standing();
    const star = standing === null ? null : (world.stars.get(standing) ?? null);
    this.hero.update(seconds, star, world.eye, this.camera.aspect, this.targets);
    this.redraw(world);
    this.writings.update(world, Date.now(), this.stars, this.hero); // the game's clock: presses survive a reload
    this.shine(renderer, this.lightOn ? this.hero.lightStrength : 0);
    this.traveller.update(
      seconds,
      world.traveller,
      world.travellerShown(),
      this.camera.position,
      this.hero.radius,
    );
    this.ribbons.show(world.links(), this.reveal.emergence);
    this.ribbons.update(seconds, world.glow, world.waysTurn);
  }

  dispose(): void {
    this.backdrop.dispose();
    this.stars.dispose();
    this.nebula.dispose();
    this.hero.dispose();
    this.ribbons.dispose();
    this.traveller.dispose();
    this.writings.dispose();
    this.reveal.dispose();
    this.back?.dispose();
  }

  /** When the sky changed, or the moments its stars come out of the fog, lay its stars out again. */
  private redraw(world: World): void {
    const revision = world.stars.revision.peek();
    const emergence = this.reveal.emergence.revision;
    const lit = world.lit?.() ?? NO_LIT;
    const litChanged = this.drawnLit.changed(lit); // asked every frame: it remembers the set it was given
    if (revision === this.drawnRevision && emergence === this.drawnEmergence && !litChanged) return;
    this.drawnRevision = revision;
    this.drawnEmergence = emergence;
    const stars = world.stars.all();
    this.stars.show(stars, lit);
    this.writings.rewritten();
    this.targets = stars.map((each) => ({ star: each, radius: starRadius(each.generality) }));
  }

  /** The star the author stands at lights the gas (its light volume recomputed when due) and the stars near it. */
  private shine(renderer: Renderer, strength: number): void {
    this.nebula.light(this.hero.lightPosition, this.hero.lightColour, strength);
    this.nebula.frame(renderer);
    this.stars.light(this.hero.lightPosition, this.hero.lightColour, strength);
  }
}
