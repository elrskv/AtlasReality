// A small orbit camera for the probe page: drag turns it, `goTo` glides to a pose. Not the game's rig (the
// page has no game); only enough to look at the scene and to fake a turn and a flight.

import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { FAR_PLANE, FIELD_OF_VIEW_DEG, NEAR_PLANE } from '../../src/engine/look';
import type { Vec3 } from '../../src/game/vec';

export interface Pose {
  x: number;
  y: number;
  z: number;
  distance: number;
  yaw: number;
  pitch: number;
}

/** Radians of turn per pixel dragged. */
const TURN_PER_PIXEL = 0.0066;
const MAX_PITCH = 1.3;
/** How fast a glide converges, 1 per second. */
const GLIDE = 5;
const TURN = Math.PI * 2;
/**
 * How near and how far a pinch or the wheel takes the eye, world units. No nearer than the arrival's 90: the
 * probe's ways are hit-tested by their far star's point on screen, and nearer a neighbour can fall behind the
 * eye while its way still shows (GPT check, 16.12).
 */
const MIN_DISTANCE = 90;
const MAX_DISTANCE = 1200;

export const START: Pose = { x: 15, y: 0, z: -35, distance: 330, yaw: 0.5, pitch: 0.25 };

export class OrbitCamera {
  readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, NEAR_PLANE, FAR_PLANE);
  private readonly pose: Pose = { ...START };
  private goal: Pose = { ...START };
  private readonly eye = new Vector3();

  constructor() {
    this.place();
  }

  /** The point looked at, as a tuple. */
  get target(): Vec3 {
    return [this.pose.x, this.pose.y, this.pose.z];
  }

  /** A finger moved by `dx`, `dy` pixels: turn at once, and drop any glide. */
  drag(dx: number, dy: number): void {
    this.pose.yaw -= dx * TURN_PER_PIXEL;
    this.pose.pitch = MathUtils.clamp(this.pose.pitch + dy * TURN_PER_PIXEL, -MAX_PITCH, MAX_PITCH);
    this.goal = { ...this.pose };
  }

  /** Nearer (`factor` below 1) or farther at once, within the probe's range; drop any glide. */
  zoom(factor: number): void {
    this.pose.distance = MathUtils.clamp(this.pose.distance * factor, MIN_DISTANCE, MAX_DISTANCE);
    this.goal = { ...this.pose };
  }

  /** Glide to the pose `to` (the yaw by the shorter way round). */
  goTo(to: Partial<Pose>): void {
    this.goal = { ...this.goal, ...to };
    const gap = (this.goal.yaw - this.pose.yaw) % TURN;
    this.goal.yaw = this.pose.yaw + (gap > Math.PI ? gap - TURN : gap < -Math.PI ? gap + TURN : gap);
  }

  /** The aspect of the screen changed. */
  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(seconds: number): void {
    const k = 1 - Math.exp(-seconds * GLIDE);
    for (const key of ['x', 'y', 'z', 'distance', 'yaw', 'pitch'] as const) {
      this.pose[key] += (this.goal[key] - this.pose[key]) * k;
    }
    this.place();
  }

  private place(): void {
    const { x, y, z, distance, yaw, pitch } = this.pose;
    const flat = Math.cos(pitch);
    this.eye.set(
      x + distance * flat * Math.sin(yaw),
      y + distance * Math.sin(pitch),
      z + distance * flat * Math.cos(yaw),
    );
    this.camera.position.copy(this.eye);
    this.camera.lookAt(x, y, z);
    this.camera.updateMatrixWorld();
  }
}

/** The pose that looks at the segment from `a` to `b` from the side, so it lies across the screen. */
export function sideView(a: Vec3, b: Vec3): Partial<Pose> {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...d);
  // The eye stands along d × up: perpendicular to the segment and level.
  const sx = d[2];
  const sz = -d[0];
  const flat = Math.hypot(sx, sz) || 1;
  return {
    x: (a[0] + b[0]) / 2,
    y: (a[1] + b[1]) / 2,
    z: (a[2] + b[2]) / 2,
    distance: MathUtils.clamp(length * 2.4, 170, 300),
    yaw: Math.atan2(sx / flat, sz / flat),
    pitch: 0.2,
  };
}

/** The pose of arriving at `at`: close, from the side the eye was on. */
export function arrival(at: Vec3): Partial<Pose> {
  return { x: at[0], y: at[1], z: at[2], distance: 90 };
}
