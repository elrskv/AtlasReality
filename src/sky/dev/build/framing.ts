// Probe 030: where the camera stands. Poses for the orbit camera of probe 029 (`../phone/orbit.ts`), and the
// two small curves the builds use.

import { MathUtils } from 'three/webgpu';
import { FIELD_OF_VIEW_DEG } from '../../src/engine/look';
import type { Vec3 } from '../../src/game/vec';
import type { Pose } from '../phone/orbit';

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Smoothstep: 0 to 1 over `x` in 0…1. */
export function ease(x: number): number {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
}

/** The view from the side and a little above, as probe 029's camera starts. */
const YAW = 0.5;
const PITCH = 0.22;
/** How much of the sphere's radius stays empty round the stars, and the stars' own size added to it. */
const MARGIN = 1.15;
const STAR_REACH = 14;
/** The camera turns this slowly (rad/s) while the sky builds, so the depth reads. */
const DRIFT = 0.05;

/** The pose that puts every one of `points` in the picture of a screen with this `aspect`. */
export function fit(points: readonly Vec3[], aspect: number): Pose {
  const sum = points.reduce<Vec3>((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
  const n = Math.max(points.length, 1);
  const centre: Vec3 = [sum[0] / n, sum[1] / n, sum[2] / n];
  const radius =
    Math.max(...points.map((p) => Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]))) +
    STAR_REACH;
  const vertical = MathUtils.degToRad(FIELD_OF_VIEW_DEG) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  const distance = (radius * MARGIN) / Math.sin(Math.min(vertical, horizontal));
  return { x: centre[0], y: centre[1], z: centre[2], distance, yaw: YAW, pitch: PITCH };
}

/** The pose that stays close behind `at`, `distance` away. */
export function follow(at: Vec3, distance: number): Pose {
  return { x: at[0], y: at[1], z: at[2], distance, yaw: YAW, pitch: PITCH };
}

/** `pose` turned a little about its target, `seconds` into the build. */
export function drifted(pose: Pose, seconds: number): Pose {
  return { ...pose, yaw: pose.yaw + DRIFT * seconds };
}
