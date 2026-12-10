// What is under the cursor (task T17): the star nearest to the point on the screen, within its drawn
// size and never less than 30 pixels across (§48), so a small star is still easy to hit with a finger.
// A way is picked by its star. Runs on pointer events, not every frame.

import { MathUtils, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { KnowledgeId } from '../game/model';
import type { Star } from '../game/stars';

/** The least a target measures across on the screen, CSS pixels (§48). */
const MIN_TARGET_PIXELS = 30;

export interface Screen {
  readonly width: number;
  readonly height: number;
}

/** A star and the radius it is drawn with, world units. */
export interface PickTarget {
  readonly star: Star;
  readonly radius: number;
}

export class Picker {
  private readonly point = new Vector3();

  /**
   * The knowledge under `x`, `y` (CSS pixels from the canvas's top left), or `null`. Of several targets
   * the one whose centre is nearest in units of its own reach wins. Stars behind the eye are skipped, and so
   * are stars behind the nearest ball whose drawn disc covers the point.
   */
  pick(
    targets: readonly PickTarget[],
    camera: PerspectiveCamera,
    screen: Screen,
    x: number,
    y: number,
  ): KnowledgeId | null {
    const focal = screen.height / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const seen = targets.flatMap(({ star, radius }) => {
      // Into the eye's own axes: x right, y up, the eye looking down −z.
      this.point.set(...star.position).applyMatrix4(camera.matrixWorldInverse);
      const depth = -this.point.z;
      if (depth <= camera.near) return [];
      const sx = screen.width / 2 + (this.point.x / depth) * focal;
      const sy = screen.height / 2 - (this.point.y / depth) * focal;
      const drawn = (radius / depth) * focal;
      return [{ id: star.id, depth, off: Math.hypot(sx - x, sy - y), drawn }];
    });
    // A ball is opaque: the nearest one whose drawn disc is under the point hides everything behind it.
    const cover = seen.reduce((near, t) => (t.off <= t.drawn && t.depth < near ? t.depth : near), Infinity);
    let best: KnowledgeId | null = null;
    let bestScore = 1;
    for (const t of seen) {
      if (t.depth > cover) continue;
      const score = t.off / Math.max(t.drawn, MIN_TARGET_PIXELS / 2);
      if (score <= bestScore) {
        bestScore = score;
        best = t.id;
      }
    }
    return best;
  }
}
