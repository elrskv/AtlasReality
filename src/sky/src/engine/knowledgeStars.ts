// Knowledge stars (task T11): one instanced sphere of plasma per star and one instanced halo sprite with
// rays. A star the author has visited burns; one not yet visited is dim. Stars come in batches (frontend
// standard, «пачки», §77): a batch is replaced or removed as a whole, the buffers are reused, and they grow
// only when the sky outgrows them — so rebuilding a batch adds nothing to the GPU's memory.

import {
  attribute,
  exp,
  float,
  instancedBufferAttribute,
  max,
  mix,
  normalLocal,
  normalView,
  positionViewDirection,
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
  type Object3D,
  type UniformNode,
} from 'three/webgpu';
import type { PlacedStar } from '../game/layout';
import { AREA_COLOURS, KNOWLEDGE_STAR, NO_AREA_COLOUR } from './look';
import { plasma } from './plasma';

/** Room for this many stars before the buffers first grow. */
const FIRST_CAPACITY = 256;
/** HDR gain of a burning surface: what makes it bloom. */
const BURN_GAIN = 1.2;
/** Halo: how fast the glow falls off; how thin and how long the rays are. */
const GLOW_FALLOFF = 11;
const RAY_THINNESS = 140;
const RAY_LENGTH = 6.4;
const HALO_GAIN = 2.6;
/** The glow of a dim star, against 1 for a burning one. */
const DIM_GLOW = 0.05;
/** Turns a star's position into the seed of its surface: neighbours look different. */
const SEED_SCALE_X = 0.0137;
const SEED_SCALE_Z = 0.0274;
/** The sphere's rings never fall below this, whatever the tier's segments. */
const MIN_RINGS = 8;

/** The radius of a star from its generality: more general knowledge is a bigger star. */
function starRadius(generality: number): number {
  const share = Math.log1p(Math.max(generality, 0)) / Math.log1p(KNOWLEDGE_STAR.generalityForMax);
  const clamped = Math.min(share, 1);
  return KNOWLEDGE_STAR.minRadius + clamped * (KNOWLEDGE_STAR.maxRadius - KNOWLEDGE_STAR.minRadius);
}

/** GPU buffers for up to `capacity` stars, and the two objects that draw them. */
class StarBuffers {
  readonly group = new Group();
  readonly tints: InstancedBufferAttribute;
  readonly centres: InstancedBufferAttribute;
  readonly spheres: InstancedMesh;
  private readonly halo: Sprite;
  private readonly haloMaterial = new SpriteNodeMaterial();
  private readonly geometry: SphereGeometry;

  constructor(
    readonly capacity: number,
    segments: number,
    private readonly elapsed: UniformNode<'float'>,
  ) {
    // Per star: colour (rgb) and burning (w: 1 burns, 0 is dim); centre (xyz) and radius (w).
    this.tints = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.centres = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.geometry = new SphereGeometry(1, segments, Math.max(segments / 2, MIN_RINGS));
    this.geometry.setAttribute('tint', this.tints);
    this.geometry.setAttribute('centre', this.centres);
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
    const material = new MeshBasicNodeMaterial();
    const surface = plasma({
      normal: normalLocal,
      normalView,
      toCamera: positionViewDirection,
      flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
      seed: centre.x.mul(SEED_SCALE_X).add(centre.z.mul(SEED_SCALE_Z)),
      colour: tint.xyz,
    });
    // A dim star is a calm, even ball; the plasma boils only on a star that burns.
    const calm = tint.xyz.mul(KNOWLEDGE_STAR.dimBrightness);
    material.colorNode = vec4(mix(calm, surface.mul(BURN_GAIN), tint.w), 1);
    return material;
  }

  private makeHaloMaterial(): SpriteNodeMaterial {
    const tint = instancedBufferAttribute<'vec4'>(this.tints, 'vec4');
    const centre = instancedBufferAttribute<'vec4'>(this.centres, 'vec4');
    const p = uv().sub(0.5).mul(2);
    const r = p.length();
    const glow = exp(r.mul(-GLOW_FALLOFF));
    const rayX = exp(p.y.abs().mul(-RAY_THINNESS)).mul(exp(p.x.abs().mul(-RAY_LENGTH)));
    const rayY = exp(p.x.abs().mul(-RAY_THINNESS)).mul(exp(p.y.abs().mul(-RAY_LENGTH)));
    const rays = max(rayX, rayY).mul(tint.w);
    const light = glow.mul(mix(float(DIM_GLOW), float(1), tint.w)).add(rays);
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

export class KnowledgeStars {
  private readonly root = new Group();
  private readonly batches = new Map<string, readonly PlacedStar[]>();
  private readonly elapsed = uniform(0);
  private readonly matrix = new Matrix4();
  private buffers: StarBuffers;

  constructor(private readonly segments: number) {
    this.buffers = new StarBuffers(FIRST_CAPACITY, segments, this.elapsed);
    this.root.add(this.buffers.group);
  }

  get object(): Object3D {
    return this.root;
  }

  /** Put batch `id` on the sky, replacing what it showed before. */
  setBatch(id: string, stars: readonly PlacedStar[]): void {
    this.batches.set(id, stars);
    this.rebuild();
  }

  /** Take batch `id` off the sky. */
  removeBatch(id: string): void {
    if (this.batches.delete(id)) this.rebuild();
  }

  update(seconds: number): void {
    this.elapsed.value += seconds;
  }

  dispose(): void {
    this.buffers.dispose();
    this.root.clear();
  }

  private rebuild(): void {
    const stars = [...this.batches.values()].flat();
    if (stars.length > this.buffers.capacity) this.grow(stars.length);
    stars.forEach((star, i) => {
      this.write(star, i);
    });
    this.buffers.show(stars.length);
  }

  private grow(needed: number): void {
    let capacity = this.buffers.capacity;
    while (capacity < needed) capacity *= 2;
    this.buffers.dispose();
    this.root.remove(this.buffers.group);
    this.buffers = new StarBuffers(capacity, this.segments, this.elapsed);
    this.root.add(this.buffers.group);
  }

  private write(star: PlacedStar, i: number): void {
    const radius = starRadius(star.generality);
    const colour = star.largeArea === null ? NO_AREA_COLOUR : AREA_COLOURS[star.largeArea];
    const [x, y, z] = star.position;
    this.matrix.makeScale(radius, radius, radius).setPosition(x, y, z);
    this.buffers.spheres.setMatrixAt(i, this.matrix);
    this.buffers.tints.array.set([...colour, star.visited ? 1 : 0], i * 4);
    this.buffers.centres.array.set([x, y, z, radius], i * 4);
  }
}
