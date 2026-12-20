// The writings of cards on the sky (spec F002): the ring round each star being written, and the strain and flash
// in the star's materials. A star whose writing is gone gets zeros (the places written last frame and not this
// one), and so does the close-up when it stands at another star than the one written. Allocates nothing per frame.

import { LoaderPose, type CardLoaders } from '../../game/card/loaderPose';
import type { StarStore } from '../../game/sky/stars';
import type { HeroStar } from '../stars/heroStar';
import { starRadius, type KnowledgeStars } from '../stars/knowledgeStars';
import { StrainPlaces, strainFlash, strainLevel } from '../core/strain';
import { WritingRing, type Locate } from './writingRing';

export class Writings {
  readonly ring = new WritingRing();
  private readonly places = new StrainPlaces();
  private readonly pose = new LoaderPose();
  private store: StarStore | null = null;
  private heroId: number | null = null;
  private heroRadius = 0;
  private stars: KnowledgeStars | null = null;

  /** Where the star of `id` is and the radius it is drawn with (the close-up's when it is the one in close-up). */
  private readonly locate: Locate = (id, into) => {
    const star = this.store?.get(id);
    if (star === undefined) return false;
    into.x = star.position[0];
    into.y = star.position[1];
    into.z = star.position[2];
    into.radius = this.heroId === id ? this.heroRadius : starRadius(star.generality);
    return true;
  };

  private readonly zero = (place: number): void => {
    this.stars?.strain(place, 0, 0);
  };

  /** The stars were rewritten (`KnowledgeStars.show`): every strain is zero now. */
  rewritten(): void {
    this.places.clear();
  }

  /** Draw the writings of `world` (none: nothing) at `nowMs` (the page's clock) over `stars` and `hero`. */
  update(
    world: { readonly stars: StarStore; readonly loaders?: CardLoaders },
    nowMs: number,
    stars: KnowledgeStars,
    hero: HeroStar,
  ): void {
    const loaders = world.loaders;
    if (loaders === undefined) return;
    this.store = world.stars;
    this.stars = stars;
    this.heroId = hero.starId;
    this.heroRadius = hero.radius;
    loaders.prune(nowMs);
    this.ring.update(loaders, nowMs, this.locate);
    this.places.begin();
    let heroLevel = 0;
    let heroFlash = 0;
    for (let i = 0; i < loaders.count; i += 1) {
      loaders.poseOf(i, nowMs, this.pose);
      const level = strainLevel(this.pose);
      const flash = strainFlash(this.pose);
      const id = loaders.idAt(i);
      const place = stars.placeOf(id);
      if (place >= 0) {
        stars.strain(place, level, flash);
        this.places.mark(place);
      }
      if (id === this.heroId) {
        heroLevel = level;
        heroFlash = flash;
      }
    }
    this.places.finish(this.zero);
    hero.strain(heroLevel, heroFlash);
  }

  dispose(): void {
    this.ring.dispose();
  }
}
