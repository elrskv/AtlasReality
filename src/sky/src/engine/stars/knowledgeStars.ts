// Knowledge stars (task T11): one instanced sphere of plasma per star and one instanced halo sprite with
// rays. A star the author has visited burns; one not yet visited is dim. Size and colour follow
// generality: a general knowledge is bigger and bluer, a particular one smaller and orange (game design,
// section 7; probe 015). The materials are `starSphere.ts` and `starHalo.ts`; this file keeps the buffers.

import { uniform } from 'three/tsl';
import {
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  SphereGeometry,
  Sprite,
  type SpriteNodeMaterial,
  type Object3D,
  type UniformNode,
  Vector3,
} from 'three/webgpu';
import type { MutableVec } from '../../game/camera/camera';
import type { KnowledgeId } from '../../game/core/model';
import { burns, type Star } from '../../game/sky/stars';
import { EmergenceBook, NO_EMERGE, type StarTimes } from '../core/emergence';
import { KNOWLEDGE_STAR, type Rgb, type StarBody } from '../core/look';
import { NO_REVEAL, type RevealBook } from '../core/ignition';
import { discStarMaterial } from './starDisc';
import { NO_LIT } from './litSet';
import { haloMaterial } from './starHalo';
import { generalityShare, temperature } from '../core/starColour';
import { type Lamp, SEED_SCALE_X, SEED_SCALE_Z, sphereMaterial } from './starSphere';

/** Room for this many stars before the buffers first grow. */
const FIRST_CAPACITY = 256;
/** The sphere's rings never fall below this, whatever the tier's segments. */
const MIN_RINGS = 8;

/** GPU buffers for up to `capacity` stars, and the two objects that draw them. */
class StarBuffers {
  readonly group = new Group();
  readonly tints: InstancedBufferAttribute;
  readonly centres: InstancedBufferAttribute;
  readonly reveals: InstancedBufferAttribute;
  readonly strains: InstancedBufferAttribute;
  /** The moment each star begins to come out of the fog (`emergence.ts`; NO_EMERGE: it is whole). */
  readonly emerges: InstancedBufferAttribute;
  /** The spheres, or `null` when the stars are discs (`starDisc.ts`). */
  readonly spheres: InstancedMesh | null;
  private readonly body: InstancedMesh | Sprite;
  private readonly halo: Sprite;
  private readonly haloMaterial: SpriteNodeMaterial;
  private readonly geometry: SphereGeometry | null;

  constructor(
    readonly capacity: number,
    segments: number,
    elapsed: UniformNode<'float'>,
    lamp: Lamp,
    shape: StarBody,
  ) {
    // Per star: colour (rgb) and burning (w: 1 burns, 0 is dim); centre (xyz) and radius (w); the moment
    // of the sky's clock it began to catch fire (NO_REVEAL: it did not).
    this.tints = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.centres = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.reveals = new InstancedBufferAttribute(new Float32Array(capacity).fill(NO_REVEAL), 1);
    // The strain of a card being written (strain.ts): its level and the flash, both 0 for a star not written.
    this.strains = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    this.emerges = new InstancedBufferAttribute(new Float32Array(capacity).fill(NO_EMERGE), 1);
    if (shape === 'sphere') {
      this.geometry = new SphereGeometry(1, segments, Math.max(segments / 2, MIN_RINGS));
      this.geometry.setAttribute('tint', this.tints);
      this.geometry.setAttribute('centre', this.centres);
      this.geometry.setAttribute('reveal', this.reveals);
      this.geometry.setAttribute('strain', this.strains);
      this.geometry.setAttribute('emerge', this.emerges);
      this.spheres = new InstancedMesh(this.geometry, sphereMaterial(elapsed, lamp), capacity);
      this.body = this.spheres;
    } else {
      this.geometry = null;
      this.spheres = null;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
      this.body = new Sprite(discStarMaterial(this, elapsed, lamp));
    }
    this.body.frustumCulled = false;
    this.haloMaterial = haloMaterial(this, elapsed);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.halo = new Sprite(this.haloMaterial);
    this.halo.frustumCulled = false;
    this.group.add(this.body, this.halo);
    this.show(0);
  }

  /** Draw the first `count` stars. */
  show(count: number): void {
    this.body.count = count;
    this.halo.count = count;
    if (this.spheres !== null) this.spheres.instanceMatrix.needsUpdate = true;
    this.tints.needsUpdate = true;
    this.centres.needsUpdate = true;
    this.reveals.needsUpdate = true;
    this.emerges.needsUpdate = true;
    this.strains.array.fill(0);
    this.strains.needsUpdate = true;
  }

  dispose(): void {
    this.geometry?.dispose();
    const material = this.body.material;
    if (!Array.isArray(material)) material.dispose();
    this.spheres?.dispose();
    this.haloMaterial.dispose();
    this.group.clear();
  }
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
  /** Where each star is among the instances, as `show` last laid them out. */
  private readonly places = new Map<KnowledgeId, number>();

  constructor(
    private readonly segments: number,
    private readonly reveals: RevealBook,
    /** A ball of triangles, or a disc (`TIER_LOOK[..].starBody`). */
    private readonly shape: StarBody = 'sphere',
    /** When the stars of an answer come out of the fog; every star is whole by default. */
    private readonly emergence: StarTimes = new EmergenceBook(),
  ) {
    this.buffers = new StarBuffers(FIRST_CAPACITY, segments, this.elapsed, this.lamp, shape);
    this.root.add(this.buffers.group);
  }

  get object(): Object3D {
    return this.root;
  }

  /**
   * Draw exactly `stars`; those of `lit` burn as a visited star does, whether visited or not (the neighbours
   * of a star shown in close-up, F002 1.2), without catching fire.
   */
  show(stars: readonly Star[], lit: ReadonlySet<KnowledgeId> = NO_LIT): void {
    if (stars.length > this.buffers.capacity) this.grow(stars.length);
    this.places.clear();
    stars.forEach((star, i) => {
      this.write(star, i, lit.has(star.id));
      this.places.set(star.id, i);
    });
    this.buffers.show(stars.length);
  }

  /** The instance that draws knowledge `id`, or -1 when the sky does not show it. */
  placeOf(id: KnowledgeId): number {
    return this.places.get(id) ?? -1;
  }

  /** Strain the star at `index`: its level and its flash (strain.ts). Zeros take it back to a plain star. */
  strain(index: number, level: number, flash: number): void {
    const array = this.buffers.strains.array;
    if (array[index * 2] === level && array[index * 2 + 1] === flash) return;
    array[index * 2] = level;
    array[index * 2 + 1] = flash;
    this.buffers.strains.needsUpdate = true;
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
    this.buffers = new StarBuffers(capacity, this.segments, this.elapsed, this.lamp, this.shape);
    this.root.add(this.buffers.group);
  }

  private write(star: Star, i: number, lit: boolean): void {
    const share = generalityShare(star.generality);
    const radius = starRadius(star.generality);
    const [x, y, z] = star.position;
    this.matrix.makeScale(radius, radius, radius).setPosition(x, y, z);
    this.buffers.spheres?.setMatrixAt(i, this.matrix);
    this.buffers.tints.array.set([...temperature(share), lit || burns(star) ? 1 : 0], i * 4);
    this.buffers.centres.array.set([x, y, z, radius], i * 4);
    this.buffers.reveals.array[i] = this.reveals.startOf(star);
    this.buffers.emerges.array[i] = this.emergence.starAt(star.id);
  }
}
