// What the engine offers the answer's director (F001 1.4, clarification 27; tasks T75 and T77): the fog and
// the moments the stars and threads of an answer come out of it. A narrow door: the game decides where the
// fog stands, how thick it is and when each star comes out; the engine only draws what it is told, from the
// sky's clock. Nothing here is called per star or per frame by the game except `showFog`'s arrays, which the
// game rewrites in place.

import { AnswerFogMesh, type FogSource } from './answerFogMesh';
import { EmergenceBook, type EmergencePlan } from '../core/emergence';

export class SkyReveal {
  readonly emergence = new EmergenceBook();
  readonly fog: AnswerFogMesh;
  /** What drives a fog of the debug hook (`debugFog.ts`); the game's own director needs none. */
  private driver: ((seconds: number) => void) | null = null;

  constructor(fogSteps: number) {
    this.fog = new AnswerFogMesh(fogSteps);
  }

  /** The sky's clock, seconds: the moments of `schedule` are on it. */
  get now(): number {
    return this.emergence.now;
  }

  /**
   * Draw the fog `source` stands for (its parts and its state are read every frame; the game moves them in
   * place), until `hideFog`. A source whose state is `none`, or whose parts have no density, shows nothing.
   */
  showFog(source: FogSource): void {
    this.fog.show(source);
  }

  /** Draw no fog. */
  hideFog(): void {
    this.fog.show(null);
  }

  /**
   * The moments the stars and threads of an answer come out of the fog, seconds from now: they are written
   * into the buffers once, and the shaders run them from the sky's clock. Whatever is not named is whole.
   */
  schedule(plan: EmergencePlan): void {
    this.emergence.schedule(plan);
  }

  /** Everything is whole at once: a skip, or an answer that did not come. */
  clear(): void {
    this.emergence.clear();
  }

  /** Run `driver` every frame, or none (`null`). */
  drive(driver: ((seconds: number) => void) | null): void {
    this.driver = driver;
  }

  /** The sky's clock ticks on; called once a frame by the scene. */
  advance(seconds: number): void {
    this.emergence.advance(seconds);
    this.driver?.(seconds);
    this.fog.update(seconds);
  }

  dispose(): void {
    this.fog.dispose();
  }
}
