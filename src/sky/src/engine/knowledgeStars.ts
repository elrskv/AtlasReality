// Knowledge stars (task T11): one instanced sphere of plasma per star and one instanced halo sprite with
// rays. A star the author has visited burns; one not yet visited is dim. Size and colour follow
// generality: a general knowledge is bigger and bluer, a particular one smaller and orange (game design,
// section 7; probe 015).

import {
  attribute,
  cos,
  exp,
  float,
  instancedBufferAttribute,
  max,
  mix,
  normalLocal,
  normalView,
  normalWorld,
  positionWorld,
  positionViewDirection,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  SphereGeometry,
  Sprite,
  SpriteNodeMaterial,
  type Node,
  type Object3D,
  type UniformNode,
  Vector3,
} from 'three/webgpu';
import type { MutableVec } from '../game/camera';
import { burns, type Star } from '../game/stars';
import { KNOWLEDGE_STAR, STAR_TEMPERATURE, type Rgb } from './look';
import { plasma } from './plasma';
import {
  catching,
  FLASH_COLOUR,
  FLASH_HALO,
  FLASH_RAYS,
  FLASH_SURFACE,
  NO_REVEAL,
  RING_GAIN,
  RING_RUN,
  RING_WIDTH,
  type RevealBook,
} from './reveal';

/** Room for this many stars before the buffers first grow. */
const FIRST_CAPACITY = 256;
/** Luminance of a burning surface, whatever its hue: its hot cells bloom. */
const BURN_GAIN = 1.3;
/** Halo: how fast the glow falls off; how thin and how long the rays are. */
const GLOW_FALLOFF = 11;
const RAY_THINNESS = 140;
const RAY_LENGTH = 6.4;
const HALO_GAIN = 2.6;
/** The halo breathes and the rays shiver, each star in its own phase: how much and how fast. */
const BREATH_DEPTH = 0.12;
const BREATH_SPEED = 1.1;
const SHIVER_DEPTH = 0.3;
const SHIVER_SPEED = 2.3;
/** Turns a star's centre into the phase of its breath. */
const PHASE_SCALE_X = 0.37;
const PHASE_SCALE_Z = 0.53;
/** The glow and the rays of a dim star, against 1 for a burning one (probe 025). */
const DIM_GLOW = 0.6;
const DIM_RAYS = 0.35;
/** Where the ring of a star catching fire starts, as a share of the halo's half-size. */
const RING_FROM = 0.12;
/** The rays turn this fast, rad/s, each star from its own angle (clarification 15). */
const RAY_TURN = 0.1;
/**
 * The author's star lights the knowledge stars nearer than LIT_REACH world units on the side facing it
 * (spec F001, clarification 14): by LIT_GAIN at the touching distance, fading to nothing at LIT_REACH.
 */
const LIT_REACH = 300;
const LIT_GAIN = 0.9;
/** How much of the plasma's pattern shows on a dim star: enough to read as a ball, not as a spotted one. */
const DIM_CONTRAST = 0.45;
/** Turns a star's position into the seed of its surface: neighbours look different. */
const SEED_SCALE_X = 0.0137;
const SEED_SCALE_Z = 0.0274;
/** The sphere's rings never fall below this, whatever the tier's segments. */
const MIN_RINGS = 8;

/** GPU buffers for up to `capacity` stars, and the two objects that draw them. */
class StarBuffers {
  readonly group = new Group();
  readonly tints: InstancedBufferAttribute;
  readonly centres: InstancedBufferAttribute;
  readonly reveals: InstancedBufferAttribute;
  readonly spheres: InstancedMesh;
  private readonly halo: Sprite;
  private readonly haloMaterial = new SpriteNodeMaterial();
  private readonly geometry: SphereGeometry;

  constructor(
    readonly capacity: number,
    segments: number,
    private readonly elapsed: UniformNode<'float'>,
    private readonly lamp: Lamp,
  ) {
    // Per star: colour (rgb) and burning (w: 1 burns, 0 is dim); centre (xyz) and radius (w); the moment
    // of the sky's clock it began to catch fire (NO_REVEAL: it did not).
    this.tints = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.centres = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.reveals = new InstancedBufferAttribute(new Float32Array(capacity).fill(NO_REVEAL), 1);
    this.geometry = new SphereGeometry(1, segments, Math.max(segments / 2, MIN_RINGS));
    this.geometry.setAttribute('tint', this.tints);
    this.geometry.setAttribute('centre', this.centres);
    this.geometry.setAttribute('reveal', this.reveals);
    this.spheres = new InstancedMesh(this.geometry, this.sphereMaterial(), capacity);
    this.spheres.frustumCulled = false;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.halo = new Sprite(this.makeHaloMaterial());
    this.halo.frustumCulled = false;
    this.group.add(this.spheres, this.halo);
    this.show(0);
  }

  /** Draw the first `count` stars. */
  show(count: number): void {
    this.spheres.count = count;
    this.halo.count = count;
    this.spheres.instanceMatrix.needsUpdate = true;
    this.tints.needsUpdate = true;
    this.centres.needsUpdate = true;
    this.reveals.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    const material = this.spheres.material;
    if (!Array.isArray(material)) material.dispose();
    this.spheres.dispose();
    this.haloMaterial.dispose();
    this.group.clear();
  }

  private sphereMaterial(): MeshBasicNodeMaterial {
    const tint = attribute<'vec4'>('tint', 'vec4');
    const centre = attribute<'vec4'>('centre', 'vec4');
    const { burn, flash } = catching(this.elapsed, tint.w, attribute<'float'>('reveal', 'float'));
    const material = new MeshBasicNodeMaterial();
    const surface = plasma({
      normal: normalLocal,
      normalView,
      toCamera: positionViewDirection,
      flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
      seed: centre.x.mul(SEED_SCALE_X).add(centre.z.mul(SEED_SCALE_Z)),
      colour: tint.xyz,
      contrast: mix(float(DIM_CONTRAST), float(1), burn),
    });
    // A star not yet visited is the same ball of plasma, banked low: cells, spots and the darker limb
    // keep it round (a flat fill read as a disc that had not loaded). A visited one burns and blooms.
    const gain = mix(float(KNOWLEDGE_STAR.dimBrightness), float(BURN_GAIN), burn);
    const flashed = vec3(...FLASH_COLOUR).mul(flash.mul(FLASH_SURFACE));
    material.colorNode = vec4(surface.mul(gain).add(flashed).add(this.lit(surface)), 1);
    return material;
  }

  /** The author's star's light on the side of this star facing it; nothing beyond LIT_REACH or when it is off. */
  private lit(surface: Node<'vec3'>): Node<'vec3'> {
    const toLamp = this.lamp.at.sub(positionWorld);
    const away = toLamp.length();
    const facing = max(normalWorld.dot(toLamp.div(max(away, 1e-3))), 0);
    const near = smoothstep(0, LIT_REACH, away).oneMinus();
    return surface.mul(this.lamp.colour).mul(facing.mul(near).mul(this.lamp.strength).mul(LIT_GAIN));
  }

  private makeHaloMaterial(): SpriteNodeMaterial {
    const tint = instancedBufferAttribute<'vec4'>(this.tints, 'vec4');
    const centre = instancedBufferAttribute<'vec4'>(this.centres, 'vec4');
    const { burn, flash, ring } = catching(
      this.elapsed,
      tint.w,
      instancedBufferAttribute<'float'>(this.reveals, 'float'),
    );
    const phase = centre.x.mul(PHASE_SCALE_X).add(centre.z.mul(PHASE_SCALE_Z));
    // The rays turn slowly, each star from its own angle.
    const angle = this.elapsed.mul(RAY_TURN).add(phase);
    const flat = uv().sub(0.5).mul(2);
    const p = vec3(
      flat.x.mul(cos(angle)).sub(flat.y.mul(sin(angle))),
      flat.x.mul(sin(angle)).add(flat.y.mul(cos(angle))),
      0,
    );
    const r = flat.length();
    const breath = sin(this.elapsed.mul(BREATH_SPEED).add(phase)).mul(BREATH_DEPTH).add(1);
    const shiver = sin(this.elapsed.mul(SHIVER_SPEED).add(phase.mul(3)))
      .mul(SHIVER_DEPTH)
      .add(1);
    const glow = exp(r.mul(-GLOW_FALLOFF).div(breath));
    const rayX = exp(p.y.abs().mul(-RAY_THINNESS)).mul(exp(p.x.abs().mul(-RAY_LENGTH).mul(shiver)));
    const rayY = exp(p.x.abs().mul(-RAY_THINNESS)).mul(exp(p.y.abs().mul(-RAY_LENGTH).mul(shiver)));
    const rays = max(rayX, rayY).mul(mix(float(DIM_RAYS), float(1), burn).add(flash.mul(FLASH_RAYS)));
    // The ring runs from the star to the halo's edge as it fades.
    const ringAt = float(RING_FROM).add(ring.oneMinus().mul(RING_RUN));
    const wave = exp(r.sub(ringAt).div(RING_WIDTH).pow(2).negate()).mul(ring).mul(RING_GAIN);
    const light = glow
      .mul(mix(float(DIM_GLOW), float(1), burn).add(flash.mul(FLASH_HALO)))
      .add(rays)
      .add(wave);
    const m = this.haloMaterial;
    m.positionNode = centre.xyz;
    m.scaleNode = centre.w.mul(KNOWLEDGE_STAR.haloRadii);
    // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
    m.colorNode = vec4(vec3(tint.xyz).mul(light).mul(HALO_GAIN), 1);
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    return m;
  }
}

/** The author's star as a lamp: where (world units), its colour, how strongly it shines (0 is off). */
interface Lamp {
  readonly at: UniformNode<'vec3'>;
  readonly colour: UniformNode<'vec3'>;
  readonly strength: UniformNode<'float'>;
}

/** Generality as a share of the most general, 0–1, on a log scale (more knowledge is particular). */
function generalityShare(generality: number): number {
  return Math.min(Math.log1p(Math.max(generality, 0)) / Math.log1p(KNOWLEDGE_STAR.generalityForMax), 1);
}

/** The radius a star of `generality` is drawn with, world units. */
export function starRadius(generality: number): number {
  return (
    KNOWLEDGE_STAR.minRadius +
    generalityShare(generality) * (KNOWLEDGE_STAR.maxRadius - KNOWLEDGE_STAR.minRadius)
  );
}

/** The seed of the surface of a star at `position`: the same one its instance is drawn with. */
export function surfaceSeed(position: readonly [number, number, number]): number {
  return position[0] * SEED_SCALE_X + position[2] * SEED_SCALE_Z;
}

/** The colour of a star of `generality`: orange → warm white → blue. */
export function starColour(generality: number): Rgb {
  return temperature(generalityShare(generality));
}

/** The colour of a star of `share` generality: orange → warm white → blue. */
function temperature(share: number): Rgb {
  const { particular, middle, general } = STAR_TEMPERATURE;
  const [from, to, t] = share < 0.5 ? [particular, middle, share * 2] : [middle, general, share * 2 - 1];
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

/**
 * The knowledge stars of the sky. The game keeps them in batches (`game/stars.ts`); here they are one set
 * of instances, rewritten whenever the sky changes. The buffers are reused and grow only when the sky
 * outgrows them, so a changing sky adds nothing to the GPU's memory.
 */
export class KnowledgeStars {
  private readonly root = new Group();
  private readonly elapsed = uniform(0);
  private readonly lamp: Lamp = {
    at: uniform(new Vector3()),
    colour: uniform(new Vector3()),
    strength: uniform(0),
  };
  private readonly matrix = new Matrix4();
  private buffers: StarBuffers;

  constructor(
    private readonly segments: number,
    private readonly reveals: RevealBook,
  ) {
    this.buffers = new StarBuffers(FIRST_CAPACITY, segments, this.elapsed, this.lamp);
    this.root.add(this.buffers.group);
  }

  get object(): Object3D {
    return this.root;
  }

  /** Draw exactly `stars`. */
  show(stars: readonly Star[]): void {
    if (stars.length > this.buffers.capacity) this.grow(stars.length);
    stars.forEach((star, i) => {
      this.write(star, i);
    });
    this.buffers.show(stars.length);
  }

  update(seconds: number): void {
    this.elapsed.value += seconds;
  }

  /** Light the stars from the author's star at `position` (world units), of `colour`, `strength` 0–1. */
  light(position: MutableVec, colour: Rgb, strength: number): void {
    this.lamp.at.value.set(position.x, position.y, position.z);
    this.lamp.colour.value.set(...colour);
    this.lamp.strength.value = strength;
  }

  dispose(): void {
    this.buffers.dispose();
    this.root.clear();
  }

  private grow(needed: number): void {
    let capacity = this.buffers.capacity;
    while (capacity < needed) capacity *= 2;
    this.buffers.dispose();
    this.root.remove(this.buffers.group);
    this.buffers = new StarBuffers(capacity, this.segments, this.elapsed, this.lamp);
    this.root.add(this.buffers.group);
  }

  private write(star: Star, i: number): void {
    const share = generalityShare(star.generality);
    const radius = starRadius(star.generality);
    const [x, y, z] = star.position;
    this.matrix.makeScale(radius, radius, radius).setPosition(x, y, z);
    this.buffers.spheres.setMatrixAt(i, this.matrix);
    this.buffers.tints.array.set([...temperature(share), burns(star) ? 1 : 0], i * 4);
    this.buffers.centres.array.set([x, y, z, radius], i * 4);
    this.buffers.reveals.array[i] = this.reveals.startOf(star);
  }
}
