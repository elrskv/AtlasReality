// Where the journey sends the camera and what it knows of it: the three views (star, constellation, sky),
// the level the camera was last sent to, and drawing back from one view to the next. Split from the
// journey to keep it short.

import { MAX_DISTANCE, type CameraRig, type Orbit } from './camera';
import type { KnowledgeId, ConstellationInfo } from '../core/model';
import { drawnBack } from './placing';
import type { StarStore } from '../sky/stars';
import type { Vec3 } from '../core/vec';
import { closeUpNearest, constellationOrbit, levelAt, skyOrbit, starOrbit, type Level } from './views';
import { signal, type ReadonlySignal } from '@preact/signals-core';

/** Where the camera was and what it was sent to, to put it back. */
export interface ViewMemory {
  readonly orbit: Orbit;
  readonly aim: { readonly level: Level; readonly distance: number };
}

export class Framing {
  /** The distance the camera was last sent to, and at what level: a wide constellation is not the sky. */
  private aim: { level: Level; distance: number } = { level: 'sky', distance: 0 };
  private readonly levelNow = signal<Level>('sky');

  /** At which of the three distances the camera is, as it was sent. */
  readonly level: ReadonlySignal<Level> = this.levelNow;

  constructor(private readonly camera: CameraRig) {}

  /** Send the camera to `wanted`, remembering it is a view of `level`; `seconds` times the glide (the reveal). */
  frame(level: Level, wanted: Orbit, seconds?: number): void {
    // The camera never stands farther than it can: a very wide view is that far, still a view of `level`.
    const orbit = wanted.distance > MAX_DISTANCE ? { ...wanted, distance: MAX_DISTANCE } : wanted;
    this.aim = { level, distance: orbit.distance };
    this.levelNow.value = level;
    this.camera.flyTo(orbit, seconds);
  }

  star(position: Vec3, seconds?: number): void {
    this.frame('star', starOrbit(position, this.camera.aspect), seconds);
  }

  constellation(positions: readonly Vec3[], seconds?: number): void {
    this.frame('constellation', constellationOrbit(positions, this.camera.aspect), seconds);
  }

  sky(positions: readonly Vec3[]): void {
    this.frame('sky', skyOrbit(positions, this.camera.aspect));
  }

  /** The screen is `aspect` wide: a view of the star at `position` is framed anew, if the hand has not moved it. */
  fit(aspect: number, position: Vec3 | undefined): void {
    if (Math.abs(aspect - this.camera.aspect) < 0.01) return;
    this.camera.aspect = aspect;
    if (position === undefined || !this.atStar) return;
    // Not framed anew from the start angle: that flew the camera in again from above (BUG-014).
    const distance = Math.min(starOrbit(position, aspect).distance, MAX_DISTANCE);
    this.aim = { level: 'star', distance };
    this.camera.refit(distance);
  }

  /** The view the camera has now, to come back to with `restore`. */
  remember(): ViewMemory {
    return { orbit: this.camera.orbit(), aim: this.aim };
  }

  /** Send the camera back to a view `remember` took. */
  restore(memory: ViewMemory): void {
    this.aim = memory.aim;
    this.levelNow.value = memory.aim.level;
    this.camera.flyTo(memory.orbit);
  }

  /**
   * The camera is on its way to a view of a star: true only while its spring runs (a flight, and also the
   * ⌖ glide back to the star), false once it has settled or the hand has taken it over.
   */
  get gliding(): boolean {
    return this.aim.level === 'star' && this.camera.gliding;
  }

  /** The camera is at a view of a star as it was sent: the screen's shape is all that changed. */
  get atStar(): boolean {
    return this.aim.level === 'star' && this.aimed();
  }

  /** The level the camera is going to: where it was sent, unless the hand has moved it nearer or farther since. */
  heading(): Level {
    return this.aimed() ? this.aim.level : levelAt(this.camera.goalDistance, this.camera.aspect);
  }

  /** Read the level the camera is at now, and keep the eye out of the star stood at; every frame. */
  refresh(store: StarStore, standing: KnowledgeId | null): void {
    // The eye keeps out of the star in close-up (BUG-003).
    const star = standing === null ? undefined : store.get(standing);
    this.camera.avoid(star?.position ?? null, closeUpNearest(this.camera.aspect));
    this.levelNow.value = this.aimed() ? this.aim.level : levelAt(this.camera.distance, this.camera.aspect);
  }

  /** One distance back from `level`: from a star, to its constellation; otherwise to the whole sky. */
  drawBack(
    level: Level,
    at: KnowledgeId | null,
    routes: readonly ConstellationInfo[],
    store: StarStore,
  ): void {
    const orbit = drawnBack(level, at, routes, store, this.camera.aspect);
    this.frame(level === 'star' ? 'constellation' : 'sky', orbit);
  }

  /** Whether the camera is still going to the distance it was last sent to: the hand has not moved it. */
  private aimed(): boolean {
    return Math.abs(this.camera.goalDistance - this.aim.distance) < 1;
  }
}
