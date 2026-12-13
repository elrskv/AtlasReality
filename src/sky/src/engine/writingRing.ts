// The ring round a star whose card is being written (spec F002, clarification 12; probe 028, variant G): an arc
// closing into a circle on the star, then going into it; at the answer a shock ring, 18 sparks and a white glow.
// One instanced sprite for every writing under way, additive, no depth write: each instance is one star's ring,
// the whole picture one TSL function of the instance's pose (`game/loaderPose.ts` says where the ring is; this
// says how it looks). The ball's own strain and flash are in the star's materials (strain.ts). The same nodes run
// on the simple tier: nothing here uses compute shaders or float targets, and the cost is the pixels of a few
// small quads (one per writing), a handful of exp() each.

import {
  atan,
  cos,
  exp,
  float,
  floor,
  fract,
  instancedBufferAttribute,
  mix,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  Group,
  InstancedBufferAttribute,
  Sprite,
  SpriteNodeMaterial,
  type Node,
  type Object3D,
} from 'three/webgpu';
import {
  BURST_RING_FROM,
  BURST_RING_TO,
  BURST_SPARKS,
  LoaderPose,
  type CardLoaders,
} from '../game/loaderPose';
import type { KnowledgeId } from '../game/model';

/** Room for this many writings before the buffers first grow. */
export const RING_FIRST_CAPACITY = 8;
/** The sprite spans this many star radii from the star's centre to an edge: the ring starts at 3 and its glow needs room. */
const HALF_RADII = 3.8;
/** The arc's body: thickness (star radii, the Gaussian's width), the soft glow round it and its share. */
const ARC_WIDTH = 0.03;
const ARC_GLOW_WIDTH = 0.12;
const ARC_GLOW = 0.4;
/** The arc's head (its leading end) tapers over this share of the circle, down to this share of the width. */
const ARC_TAPER = 0.14;
const ARC_HEAD_WIDTH = 0.25;
/** How bright, in HDR (the bloom lifts it): the arc, the shock ring, the sparks, the white glow. */
const ARC_GAIN = 1.9;
const SHOCK_GAIN = 2.2;
const SPARK_GAIN = 3.2;
const POP_GAIN = 0.9;
/** The shock ring's width (star radii) at its start and how much wider it gets; the glow's falloff. */
const SHOCK_WIDTH = 0.05;
const SHOCK_SPREAD = 1.2;
const POP_FALLOFF = 3;
/** A spark's size (star radii), how far each flies (star radii: nearest and the spread of the others), its jitter in its cell. */
const SPARK_SIZE = 0.075;
const SPARK_REACH_FROM = 2.2;
const SPARK_REACH_SPREAD = 0.9;
const SPARK_JITTER = 0.5;
const ARC_COLOUR = [1.0, 0.72, 0.36] as const;
const FLASH_WHITE = [1.0, 0.93, 0.82] as const;
const RING_ORDER = 2;
const TURN = 2 * Math.PI;

/** A star's place and radius, as the ring draws it. */
export interface StarSpot {
  x: number;
  y: number;
  z: number;
  /** The radius the star is drawn with now: a star in close-up is larger than its instance. */
  radius: number;
}

/** Where the star of `id` is and how large it is drawn, into `into`; `false` when the sky does not show it. */
export type Locate = (id: KnowledgeId, into: StarSpot) => boolean;

/** The capacity after `needed` instances were asked for, from `capacity`: grows by doubling. */
export function grownCapacity(capacity: number, needed: number): number {
  let grown = Math.max(capacity, 1);
  while (grown < needed) grown *= 2;
  return grown;
}

/** Writes instance `i`: the star's centre and radius, and the pose's arc, ring distance, ring opacity and burst. */
export function writeInstance(
  centres: Record<number, number>,
  poses: Record<number, number>,
  i: number,
  spot: StarSpot,
  pose: LoaderPose,
): void {
  centres[i * 4] = spot.x;
  centres[i * 4 + 1] = spot.y;
  centres[i * 4 + 2] = spot.z;
  centres[i * 4 + 3] = spot.radius;
  poses[i * 4] = pose.arc;
  poses[i * 4 + 1] = pose.radius;
  poses[i * 4 + 2] = pose.ringAlpha;
  poses[i * 4 + 3] = pose.burst;
}

/** A hash of `x`: 0–1, the same for the same `x`. */
function hash(x: Node<'float'>): Node<'float'> {
  return fract(sin(x.mul(12.9898)).mul(43758.5453));
}

/** The picture at the instance's pose: the colour added to the frame, in the sprite's star radii. */
function picture(centre: Node<'vec4'>, pose: Node<'vec4'>): { colour: Node<'vec3'>; scale: Node<'float'> } {
  const arc = pose.x;
  const burst = pose.w;
  const p = uv()
    .sub(0.5)
    .mul(2 * HALF_RADII);
  const d = p.length();
  // Turns round the circle, clockwise from the top: 0 at 12 o'clock, 1 after the full circle.
  const turn = fract(atan(p.x, p.y).div(TURN));

  // The arc: from the top clockwise to `arc`; its head tapers, thin and dim, and the taper goes as it closes.
  const behind = arc.sub(turn);
  const taperLength = float(ARC_TAPER)
    .mul(smoothstep(0.85, 1, arc).oneMinus())
    .max(1e-3);
  const taper = behind.div(taperLength).clamp(0, 1);
  const cut = smoothstep(0, 0.004, behind);
  const width = mix(float(ARC_HEAD_WIDTH), float(1), taper).mul(ARC_WIDTH);
  const off = d.sub(pose.y).abs();
  const body = exp(off.div(width).pow(2).negate());
  const glow = exp(
    off
      .div(width.mul(ARC_GLOW_WIDTH / ARC_WIDTH))
      .pow(2)
      .negate(),
  ).mul(ARC_GLOW);
  const arcLight = body.add(glow).mul(cut).mul(taper.mul(0.6).add(0.4)).mul(pose.z).mul(ARC_GAIN);

  // The burst: progress 0–1 while it plays, -1 when it does not.
  const playing = burst.greaterThan(-0.5).select(float(1), float(0));
  const b = burst.max(0);
  const fade = b.oneMinus();
  const eased = fade.pow(3).oneMinus();
  const shockAt = mix(float(BURST_RING_FROM), float(BURST_RING_TO), eased);
  const shockWidth = float(SHOCK_WIDTH).mul(eased.mul(SHOCK_SPREAD).add(1));
  const shock = exp(d.sub(shockAt).div(shockWidth).pow(2).negate()).mul(fade.pow(1.2)).mul(SHOCK_GAIN);

  // BURST_SPARKS sparks, one to a slice of the circle, each at its own angle and reach; they fly out and shrink.
  const slice = floor(turn.mul(BURST_SPARKS));
  const sparkTurn = slice.add(0.5).add(hash(slice).sub(0.5).mul(SPARK_JITTER)).div(BURST_SPARKS);
  const sparkAngle = sparkTurn.mul(TURN);
  const reach = mix(
    float(BURST_RING_FROM),
    hash(slice.add(7.1)).mul(SPARK_REACH_SPREAD).add(SPARK_REACH_FROM),
    eased,
  );
  const sparkAt = vec2(sin(sparkAngle), cos(sparkAngle)).mul(reach);
  const spark = exp(p.sub(sparkAt).length().div(SPARK_SIZE).pow(2).negate()).mul(fade).mul(SPARK_GAIN);

  // The white glow round the ball, strongest as the burst begins (the ball itself whitens in its material).
  const pop = exp(d.sub(1).max(0).mul(-POP_FALLOFF)).mul(fade).mul(POP_GAIN);

  const white = vec3(...FLASH_WHITE).mul(shock.add(spark).add(pop).mul(playing));
  return {
    colour: vec3(...ARC_COLOUR)
      .mul(arcLight)
      .add(white),
    scale: centre.w.mul(2 * HALF_RADII),
  };
}

/** GPU buffers for up to `capacity` writings and the sprite that draws them. */
class RingBuffers {
  readonly centres: InstancedBufferAttribute;
  readonly poses: InstancedBufferAttribute;
  readonly sprite: Sprite;
  private readonly material = new SpriteNodeMaterial();

  constructor(readonly capacity: number) {
    // Per writing: the star's centre (xyz) and the radius it is drawn with (w); the pose: the arc's share of
    // the circle, the ring's distance, its opacity, the burst's progress (-1: none).
    this.centres = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.poses = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const centre = instancedBufferAttribute<'vec4'>(this.centres, 'vec4');
    const pose = instancedBufferAttribute<'vec4'>(this.poses, 'vec4');
    const { colour, scale } = picture(centre, pose);
    const m = this.material;
    m.positionNode = centre.xyz;
    m.scaleNode = scale;
    // Additive blending weighs the colour by alpha: alpha 1 keeps the light as written.
    m.colorNode = vec4(colour, 1);
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite, as in knowledgeStars.ts.
    this.sprite = new Sprite(m);
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = RING_ORDER;
    // One instance of nothing (radius 0, opacity 0) so that the shader is built with the scene, not at the first writing.
    this.sprite.count = 1;
  }

  dispose(): void {
    this.material.dispose();
  }
}

/** The rings of the writings under way, round their stars. */
export class WritingRing {
  private buffers = new RingBuffers(RING_FIRST_CAPACITY);
  private readonly pose = new LoaderPose();
  private readonly spot: StarSpot = { x: 0, y: 0, z: 0, radius: 0 };
  /** The one object in the scene; the sprite inside it changes when the buffers grow. */
  private readonly root = new Group();

  constructor() {
    this.root.add(this.buffers.sprite);
  }

  get object(): Object3D {
    return this.root;
  }

  /** Draw the rings of the writings in `loaders` at `nowMs` (the page's clock); `locate` says where each star is. */
  update(loaders: CardLoaders, nowMs: number, locate: Locate): void {
    const wanted = loaders.count;
    if (wanted > this.buffers.capacity) this.grow(grownCapacity(this.buffers.capacity, wanted));
    const { centres, poses } = this.buffers;
    let drawn = 0;
    for (let i = 0; i < wanted; i += 1) {
      if (!locate(loaders.idAt(i), this.spot)) continue;
      loaders.poseOf(i, nowMs, this.pose);
      writeInstance(centres.array, poses.array, drawn, this.spot, this.pose);
      drawn += 1;
    }
    this.buffers.sprite.count = drawn;
    centres.needsUpdate = true;
    poses.needsUpdate = true;
  }

  /** Stop drawing the instance kept for the shader's build: nothing is written yet. */
  release(): void {
    this.buffers.sprite.count = 0;
  }

  dispose(): void {
    this.buffers.dispose();
    this.root.clear();
  }

  private grow(capacity: number): void {
    this.root.remove(this.buffers.sprite);
    this.buffers.dispose();
    this.buffers = new RingBuffers(capacity);
    this.root.add(this.buffers.sprite);
  }
}
