// Probe 029: the sky of the page, made of the product's own modules (the simple tier's look). The page
// decides which scene each part goes into: one scene for variants a and b, two layers for c and d.

import { MathUtils, type Object3D, type Renderer, type Vector3 } from 'three/webgpu';
import { Backdrop } from '../../src/engine/backdrop';
import { KnowledgeStars } from '../../src/engine/knowledgeStars';
import { FIELD_OF_VIEW_DEG, TIER_LOOK } from '../../src/engine/look';
import { Nebula } from '../../src/engine/nebula';
import { RevealBook } from '../../src/engine/reveal';
import { Ribbons } from '../../src/engine/ribbons';
import { LinkGlow } from '../../src/game/linkGlow';
import { DiscStars, hideSpheres } from './discStars';
import { sceneLinks, STARS } from './scene';

const LOOK = TIER_LOOK.simple;

export type Variant = 'a' | 'b' | 'c' | 'd';

export class Sky {
  readonly backdrop = new Backdrop(LOOK.backdropStars);
  readonly nebula = new Nebula(LOOK);
  readonly ribbons = new Ribbons(LOOK.linkDashes);
  readonly glow = new LinkGlow();
  private readonly stars = new KnowledgeStars(LOOK.starSegments, new RevealBook());
  private readonly discs: DiscStars | null;

  constructor(variant: Variant) {
    this.stars.show(STARS);
    this.ribbons.show(sceneLinks());
    this.discs = variant === 'd' ? new DiscStars(STARS) : null;
    if (this.discs !== null) hideSpheres(this.stars);
  }

  /** What goes into the far layer: the gas and the stars of the backdrop. */
  get far(): readonly Object3D[] {
    return [this.backdrop.object, this.nebula.object];
  }

  /** What goes into the near layer: the knowledge stars, the discs of variant d, the ways and the route. */
  get near(): readonly Object3D[] {
    const discs = this.discs === null ? [] : [this.discs.sprite];
    return [this.ribbons.object, this.stars.object, ...discs];
  }

  async prepare(renderer: Renderer): Promise<void> {
    await this.nebula.prepare(renderer, false);
  }

  /** The screen is `height` CSS pixels high: sizes in pixels become sizes on the sky. */
  setHeight(height: number): void {
    const fov = MathUtils.degToRad(FIELD_OF_VIEW_DEG);
    this.backdrop.setPixelAngle(fov / height);
    this.ribbons.setPixelAngle((2 * Math.tan(fov / 2)) / height);
  }

  update(seconds: number, eye: Vector3): void {
    this.backdrop.update(seconds, eye);
    this.stars.update(seconds);
    this.discs?.update(seconds);
    this.nebula.update(seconds);
    this.glow.advance(seconds);
    this.ribbons.update(seconds, this.glow);
  }

  dispose(): void {
    this.backdrop.dispose();
    this.stars.dispose();
    this.discs?.dispose();
    this.nebula.dispose();
    this.ribbons.dispose();
  }
}
