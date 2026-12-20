// What is under the cursor (task T17): the star nearest to the point on the screen, within its drawn
// size and never less than 30 pixels across (§48), so a small star is still easy to hit with a finger.
// A way is picked by its star. Runs on pointer events, not every frame.

import { MathUtils, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { KnowledgeId } from '../../game/core/model';
import type { Star } from '../../game/sky/stars';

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
  private readonly ray = new Vector3();

  /**
   * The knowledge under `x`, `y` (CSS pixels from the canvas's top left), or `null`. Of several targets
   * the one whose centre is nearest in units of its own reach wins. Stars behind the eye are skipped. A ball
   * is opaque: the ray through the point stops at the nearest ball it enters. A ball the ray enters further
   * on is skipped, and so is a star off the ray whose nearest point lies beyond that stop; the ball the ray enters can always be picked.
   */
  pick(
    targets: readonly PickTarget[],
    camera: PerspectiveCamera,
    screen: Screen,
    x: number,
    y: number,
  ): KnowledgeId | null {
    const focal = screen.height / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2);
    // The ray through the point, in the eye's own axes: x right, y up, the eye looking down −z.
    this.ray.set((x - screen.width / 2) / focal, (screen.height / 2 - y) / focal, -1).normalize();
    const seen = targets.flatMap(({ star, radius }) => {
      this.point.set(...star.position).applyMatrix4(camera.matrixWorldInverse);
      const depth = -this.point.z;
      if (depth <= camera.near) return [];
      const sx = screen.width / 2 + (this.point.x / depth) * focal;
      const sy = screen.height / 2 - (this.point.y / depth) * focal;
      const along = this.point.dot(this.ray);
      const away = this.point.length();
      const missed = away * away - along * along - radius * radius;
      const entered = missed <= 0 && along > 0 ? along - Math.sqrt(-missed) : Infinity;
      return [
        {
          id: star.id,
          // How far the star begins: where the ray enters it, or, off the ray, its nearest point.
          front: entered < Infinity ? entered : away - radius,
          entered,
          off: Math.hypot(sx - x, sy - y),
          drawn: (radius / depth) * focal,
        },
      ];
    });
    const cover = seen.reduce((near, t) => Math.min(near, t.entered), Infinity);
    let best: KnowledgeId | null = null;
    let bestScore = 1;
    for (const t of seen) {
      if (t.front > cover) continue;
      const reach = t.off / Math.max(t.drawn, MIN_TARGET_PIXELS / 2);
      // A ball the ray enters is under the point even where its silhouette outgrows the drawn disc.
      const score = t.entered < Infinity ? Math.min(reach, 1) : reach;
      if (score <= bestScore) {
        bestScore = score;
        best = t.id;
      }
    }
    return best;
  }
}
