// The camera rig (task T15; game design, sections 5 and 13). The camera orbits a point it looks at:
// rotating turns around the point, moving shifts the point in the plane of the screen («the sky is taken
// by the hand»), the wheel and the pinch go nearer and, at the near limit, forward. Flights and «⌖» glide
// on a critically damped spring. Hands off, the camera coasts and settles (inertia).
// Every frame `update` writes into `eye` and `target` in place: nothing is created per frame.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import { SelfTurn } from './selfTurn';
import { SPRING_STEP, stepSpring } from './spring';
import type { Vec3 } from '../core/vec';

/** A pose of the rig: the point looked at, how far the eye stands, from which side (radians). */
export interface Orbit {
  readonly target: Vec3;
  readonly distance: number;
  readonly yaw: number;
  readonly pitch: number;
}

export interface MutableVec {
  x: number;
  y: number;
  z: number;
}

/** Radians of turn per pixel dragged: as fast as probe 021's orbit (2π over a 945-pixel-high screen). */
const TURN_PER_PIXEL = 0.0066;
/** World units moved per pixel dragged, per unit of distance: far away the sky moves fast, near — finely. */
const SHIFT_PER_PIXEL = 0.0016;
/** How much one unit of `dolly` changes the distance, as a share (exponential). */
export const DOLLY_RATE = 0.15;
/** Nearest and farthest the eye stands from the point; how far the point may leave the centre. */
export const MIN_DISTANCE = 12;
export const MAX_DISTANCE = 3_040;
export const SKY_EDGE = 900;
/** How far inside the star kept out the eye may be by rounding, world units. */
const KEEP_OUT_SLACK = 1e-6;
/** The eye never looks straight down or up: the horizon would spin. */
const MAX_PITCH = 1.45;
/** How fast coasting dies down, per second; how fast a flight converges, radians per second. */
const COAST_DAMPING = 7;
const FLIGHT_FREQUENCY = 4.5;
/** A timed glide: the spring's frequency is this over its time (the pull is under a tenth of a percent by then). */
const TIMED_STIFFNESS = 10;
const MIN_TIMED_SECONDS = 0.05;
/** A flight is over when every part of the pose is this close to its goal and this slow. */
const ARRIVED = { gap: 0.02, speed: 0.05 };
/** A sample of the hand's speed weighs this much against the previous ones (smoothing). */
const SPEED_SMOOTHING = 0.5;

const TURN = Math.PI * 2;
const PARTS = 6;
/** Indices of the parts of a pose in the rig's arrays. */
const X = 0;
const Y = 1;
const Z = 2;
const DISTANCE = 3;
const YAW = 4;
const PITCH = 5;

export class CameraRig {
  /** Target x, y, z, distance, yaw, pitch. */
  private readonly pose = new Float64Array(PARTS);
  private readonly velocity = new Float64Array(PARTS);
  private readonly goal = new Float64Array(PARTS);
  /** What the hand moved since the last frame, by part. */
  private readonly handMoved = new Float64Array(PARTS);
  private flying = false;
  /** The spring of the glide under way: its frequency, and the seconds a timed glide still has (else infinite). */
  private frequency = FLIGHT_FREQUENCY;
  private timeLeft = Infinity;
  private held = false;
  private anchor: Orbit | null = null;
  /** The star in close-up the eye may not enter by zooming (BUG-003): its centre, or none; how near it may come. */
  private keepOut: Vec3 | null = null;
  private keepNearest = 0;
  /** The pose before the last move by hand or coasting, to undo it if it took the eye into that star. */
  private readonly saved = new Float64Array(PARTS);
  private readonly shifted = signal(false);
  private readonly selfTurn = new SelfTurn();

  /** Where the eye stands and the point it looks at; rewritten by every `update`. */
  readonly eye: MutableVec = { x: 0, y: 0, z: 0 };
  readonly target: MutableVec = { x: 0, y: 0, z: 0 };

  /** The screen's width over its height, kept by the page: the view of a star steps back on a narrow one. */
  aspect = 1;

  /** The view was moved away from the star by hand: «⌖» brings it back. */
  readonly moved: ReadonlySignal<boolean> = this.shifted;

  constructor(start: Orbit) {
    this.setPose(this.pose, start);
    this.anchor = start;
    this.writeOut();
  }

  /** The current distance from the point looked at. */
  get distance(): number {
    return this.pose[DISTANCE] ?? 0;
  }

  /** The pose the camera is at, or going to when a flight is under way; a new object (for events, not frames). */
  orbit(): Orbit {
    const p = this.flying ? this.goal : this.pose;
    return {
      target: [p[X] ?? 0, p[Y] ?? 0, p[Z] ?? 0],
      distance: p[DISTANCE] ?? 0,
      yaw: p[YAW] ?? 0,
      pitch: p[PITCH] ?? 0,
    };
  }

  /** The point looked at, as a new vector (for events, not frames). */
  lookingAt(): Vec3 {
    return [this.pose[X] ?? 0, this.pose[Y] ?? 0, this.pose[Z] ?? 0];
  }

  /** The camera is gliding to a view (a flight), not held by a hand or coasting. */
  get gliding(): boolean {
    return this.flying;
  }

  /** The distance the eye is going to: where a flight ends, or where it is now. */
  get goalDistance(): number {
    return (this.flying ? this.goal[DISTANCE] : this.pose[DISTANCE]) ?? 0;
  }

  /**
   * The hand holds the sky (`true`) or let it go: while held, the rig learns the hand's speed. Holding
   * alone does not stop a flight — a tap is not a move; turning, moving and going nearer do.
   */
  hold(held: boolean): void {
    this.held = held;
    this.selfTurn.disturb();
    if (held && !this.flying) this.velocity.fill(0);
  }

  /** Turn around the point by a drag of `dx`, `dy` pixels. */
  rotate(dx: number, dy: number): void {
    this.selfTurn.disturb();
    this.takeOver();
    const before = this.save();
    this.nudge(YAW, -dx * TURN_PER_PIXEL);
    this.nudge(PITCH, dy * TURN_PER_PIXEL);
    this.pose[PITCH] = clamp(this.pose[PITCH] ?? 0, -MAX_PITCH, MAX_PITCH);
    this.keepOutside(before);
  }

  /** Move the point by a drag of `dx`, `dy` pixels: the sky follows the hand. */
  pan(dx: number, dy: number): void {
    this.selfTurn.disturb();
    this.takeOver();
    this.shifted.value = true;
    const k = SHIFT_PER_PIXEL * this.distance;
    const { right, up } = this.axes();
    const before = this.save();
    this.nudge(X, (-right[0] * dx + up[0] * dy) * k);
    this.nudge(Y, (-right[1] * dx + up[1] * dy) * k);
    this.nudge(Z, (-right[2] * dx + up[2] * dy) * k);
    this.keepInside();
    this.keepOutside(before);
  }

  /** From now on zooming never brings the eye nearer than `nearest` to `centre` (`null`: no star to avoid). */
  avoid(centre: Vec3 | null, nearest: number): void {
    this.keepOut = centre;
    this.keepNearest = nearest;
  }

  /**
   * Go nearer (`amount` > 0) or farther; at the near limit the point itself goes forward. Looking at the star
   * in close-up, the zoom stops short of it instead; nothing carries the eye into it.
   */
  dolly(amount: number): void {
    this.selfTurn.disturb();
    this.takeOver();
    this.shifted.value = true;
    const wanted = this.distance * Math.exp(-amount * DOLLY_RATE);
    // The eye moves along its line of sight by `distance − wanted`, the point going forward or not.
    this.zoom(Math.max(wanted, this.distance - this.clearAhead()));
  }

  private zoom(wanted: number): void {
    const next = clamp(wanted, MIN_DISTANCE, MAX_DISTANCE);
    const forward = Math.max(MIN_DISTANCE - wanted, 0);
    if (forward > 0) {
      const [bx, by, bz] = this.backward();
      this.pose[X] = (this.pose[X] ?? 0) - bx * forward;
      this.pose[Y] = (this.pose[Y] ?? 0) - by * forward;
      this.pose[Z] = (this.pose[Z] ?? 0) - bz * forward;
      this.keepInside();
    }
    this.pose[DISTANCE] = next;
  }

  /**
   * How far the eye may go straight ahead before it enters the star kept out: 0 when it is inside already,
   * infinitely far when the star is not in its way (or there is none).
   */
  private clearAhead(): number {
    const c = this.keepOut;
    if (c === null) return Infinity;
    const [bx, by, bz] = this.backward();
    const d = this.distance;
    const ux = (this.pose[X] ?? 0) + bx * d - c[0];
    const uy = (this.pose[Y] ?? 0) + by * d - c[1];
    const uz = (this.pose[Z] ?? 0) + bz * d - c[2];
    const far = ux * ux + uy * uy + uz * uz - this.keepNearest * this.keepNearest;
    if (far <= 0) return 0;
    // The centre lies `ahead` in front of the eye; the line of sight meets the sphere where t² − 2·ahead·t + far = 0.
    const ahead = bx * ux + by * uy + bz * uz;
    const square = ahead * ahead - far;
    return ahead <= 0 || square < 0 ? Infinity : ahead - Math.sqrt(square);
  }

  /** Remember the pose before a move by hand or coasting; how far the eye stands from the star kept out. */
  private save(): number {
    this.saved.set(this.pose);
    return this.eyeOff();
  }

  /** Undo the move since `save` if it took the eye into the star kept out (and not out of it). */
  private keepOutside(before: number): void {
    const now = this.eyeOff();
    // A zoom stops the eye on the sphere itself, within rounding: turning there must stay free.
    if (now >= this.keepNearest - KEEP_OUT_SLACK || now >= before - KEEP_OUT_SLACK) return;
    this.pose.set(this.saved);
    this.velocity.fill(0);
    this.handMoved.fill(0);
  }

  private eyeOff(): number {
    const [bx, by, bz] = this.backward();
    const d = this.distance;
    return this.fromKeptOut(
      (this.pose[X] ?? 0) + bx * d,
      (this.pose[Y] ?? 0) + by * d,
      (this.pose[Z] ?? 0) + bz * d,
    );
  }

  /** How far the point `x`, `y`, `z` is from the star kept out; infinitely far when there is none. */
  private fromKeptOut(x: number, y: number, z: number): number {
    const c = this.keepOut;
    return c === null ? Infinity : Math.hypot(x - c[0], y - c[1], z - c[2]);
  }

  /**
   * Glide to `orbit`; it becomes the view «⌖» returns to. With `seconds` the glide is timed (the answer
   * reveal): the spring is stiffened to it and the camera is at the pose when the time is up.
   */
  flyTo(orbit: Orbit, seconds?: number): void {
    this.anchor = orbit;
    this.shifted.value = false;
    this.glide(orbit, seconds);
  }

  /**
   * The screen changed shape (BUG-014): the view keeps its point and the angle the hand turned it to; only
   * its distance glides to `distance`, and «⌖» comes back to that distance too.
   */
  refit(distance: number): void {
    if (this.anchor !== null) this.anchor = { ...this.anchor, distance };
    // A flight under way keeps its speed: only its goal's distance changes.
    if (this.flying) this.goal[DISTANCE] = distance;
    else this.glide({ ...this.orbit(), distance });
  }

  /** Glide back to the last view a flight set. */
  resetView(): void {
    if (this.anchor === null) return;
    this.shifted.value = false;
    this.glide(this.anchor);
  }

  /** Advance by `seconds`: coast, or follow the flight's spring; then write `eye` and `target`. */
  update(seconds: number): void {
    if (seconds > 0) {
      const before = this.save();
      if (this.flying) this.followSpring(seconds);
      else if (this.held) this.learnSpeed(seconds);
      else this.coast(seconds);
      // Turning around the point looked at is a change of the yaw alone: the distance holds, and nothing
      // is eased toward (no flight is on while it turns).
      this.pose[YAW] = (this.pose[YAW] ?? 0) + this.selfTurn.advance(seconds, this.flying || this.held);
      // A flight goes to its view whatever lies on the way; coasting and the self-turn keep out of the star.
      if (!this.flying) this.keepOutside(before);
    }
    this.handMoved.fill(0);
    this.writeOut();
  }

  /** The hand moves the sky: a flight stops where it is, and its speed is not carried on. */
  private takeOver(): void {
    if (!this.flying) return;
    this.flying = false;
    this.velocity.fill(0);
  }

  private glide(orbit: Orbit, seconds?: number): void {
    this.selfTurn.disturb();
    this.timeLeft = seconds === undefined ? Infinity : Math.max(seconds, MIN_TIMED_SECONDS);
    this.frequency = seconds === undefined ? FLIGHT_FREQUENCY : TIMED_STIFFNESS / this.timeLeft;
    this.setPose(this.goal, orbit);
    // The shorter way round.
    const yaw = this.pose[YAW] ?? 0;
    this.goal[YAW] = yaw + wrapAngle((this.goal[YAW] ?? 0) - yaw);
    this.velocity.fill(0);
    this.flying = true;
  }

  private nudge(part: number, by: number): void {
    this.pose[part] = (this.pose[part] ?? 0) + by;
    this.handMoved[part] = (this.handMoved[part] ?? 0) + by;
  }

  private learnSpeed(seconds: number): void {
    for (let i = 0; i < PARTS; i++) {
      const sample = (this.handMoved[i] ?? 0) / seconds;
      this.velocity[i] = (this.velocity[i] ?? 0) + (sample - (this.velocity[i] ?? 0)) * SPEED_SMOOTHING;
    }
  }

  private coast(seconds: number): void {
    const keep = Math.exp(-COAST_DAMPING * seconds);
    for (let i = 0; i < PARTS; i++) {
      this.pose[i] = (this.pose[i] ?? 0) + (this.velocity[i] ?? 0) * seconds;
      this.velocity[i] = (this.velocity[i] ?? 0) * keep;
    }
    this.pose[PITCH] = clamp(this.pose[PITCH] ?? 0, -MAX_PITCH, MAX_PITCH);
    this.pose[DISTANCE] = clamp(this.pose[DISTANCE] ?? 0, MIN_DISTANCE, MAX_DISTANCE);
    this.keepInside();
  }

  private followSpring(seconds: number): void {
    const w = this.frequency;
    this.timeLeft -= seconds;
    // Semi-implicit Euler holds only while w·dt is small: a short timed glide has a stiff spring, so a frame
    // is cut into steps of w·dt <= SPRING_STEP, and the gap never grows.
    const steps = Math.max(1, Math.ceil((w * seconds) / SPRING_STEP));
    const dt = seconds / steps;
    let settled = true;
    for (let s = 0; s < steps; s++) {
      settled = stepSpring(this.pose, this.velocity, this.goal, w, dt, ARRIVED);
    }
    // A timed glide is at its pose when its time is up, however far the spring still was.
    if (settled || this.timeLeft <= 0) {
      this.pose.set(this.goal);
      this.velocity.fill(0);
      this.flying = false;
    }
  }

  /** The unit vector from the point to the eye. */
  private backward(): Vec3 {
    const yaw = this.pose[YAW] ?? 0;
    const pitch = this.pose[PITCH] ?? 0;
    return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
  }

  /** The screen's right and up in the world. */
  private axes(): { right: Vec3; up: Vec3 } {
    const yaw = this.pose[YAW] ?? 0;
    const pitch = this.pose[PITCH] ?? 0;
    const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up: Vec3 = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
    return { right, up };
  }

  private keepInside(): void {
    const x = this.pose[X] ?? 0;
    const y = this.pose[Y] ?? 0;
    const z = this.pose[Z] ?? 0;
    const reach = Math.hypot(x, y, z);
    if (reach <= SKY_EDGE) return;
    const k = SKY_EDGE / reach;
    this.pose[X] = x * k;
    this.pose[Y] = y * k;
    this.pose[Z] = z * k;
  }

  private setPose(into: Float64Array, orbit: Orbit): void {
    into.set([...orbit.target, orbit.distance, orbit.yaw, clamp(orbit.pitch, -MAX_PITCH, MAX_PITCH)]);
  }

  /** Runs every frame: scalars only, no vectors made. */
  private writeOut(): void {
    const yaw = this.pose[YAW] ?? 0;
    const pitch = this.pose[PITCH] ?? 0;
    const d = this.distance;
    this.target.x = this.pose[X] ?? 0;
    this.target.y = this.pose[Y] ?? 0;
    this.target.z = this.pose[Z] ?? 0;
    this.eye.x = this.target.x + Math.cos(pitch) * Math.sin(yaw) * d;
    this.eye.y = this.target.y + Math.sin(pitch) * d;
    this.eye.z = this.target.z + Math.cos(pitch) * Math.cos(yaw) * d;
  }
}

/** The pose that looks at `target` from the side `from` points to, `distance` away. */
export function orbitFrom(target: Vec3, from: Vec3, distance: number): Orbit {
  const l = Math.hypot(...from) || 1;
  return { target, distance, yaw: Math.atan2(from[0], from[2]), pitch: Math.asin(clamp(from[1] / l, -1, 1)) };
}

const clamp = (v: number, low: number, high: number): number => Math.min(Math.max(v, low), high);

/** `a` brought into (−π, π]. */
function wrapAngle(a: number): number {
  const wrapped = a - TURN * Math.floor((a + Math.PI) / TURN);
  return wrapped === -Math.PI ? Math.PI : wrapped;
}
