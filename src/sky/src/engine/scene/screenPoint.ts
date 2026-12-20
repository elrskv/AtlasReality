// Where a world point lands on the screen: the camera's view and the canvas's size, no allocation.

import { MathUtils, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { ScreenPoint } from '../../game/labels/labels';
import type { Vec3 } from '../../game/core/vec';

const scratch = new Vector3();

/**
 * Write where `position` lands on a canvas of `viewport` CSS pixels seen through `camera` into `into` (x, y from
 * the canvas's top left, depth, scale: pixels per world unit there); `false` where it is behind the eye. Leaves
 * `into.radius` alone.
 */
export function screenPoint(
  camera: PerspectiveCamera,
  viewport: { readonly width: number; readonly height: number },
  position: Vec3,
  into: ScreenPoint,
): boolean {
  const point = scratch.set(position[0], position[1], position[2]);
  point.applyMatrix4(camera.matrixWorldInverse);
  const depth = -point.z;
  if (depth <= camera.near) return false;
  const focal = viewport.height / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2);
  into.x = viewport.width / 2 + (point.x / depth) * focal;
  into.y = viewport.height / 2 - (point.y / depth) * focal;
  into.depth = depth;
  into.scale = focal / depth;
  return true;
}
