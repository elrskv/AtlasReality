// Probe 029, variant d: a light knowledge star. In place of an instanced sphere of 32 segments, each star
// is a camera-facing quad; the fragment shader rebuilds the sphere's normal from the quad's uv, draws the
// same plasma on it and cuts a round, anti-aliased limb by the screen-space slope of the radius. The edge
// is round at any zoom (a mesh's is a polygon), and the vertex work is four vertices per star.

import {
  cameraPosition,
  cameraWorldMatrix,
  float,
  fwidth,
  instancedBufferAttribute,
  max,
  mix,
  sqrt,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { InstancedBufferAttribute, Sprite, SpriteNodeMaterial } from 'three/webgpu';
import { starRadius, surfaceSeed, type KnowledgeStars } from '../../src/engine/knowledgeStars';
import { KNOWLEDGE_STAR } from '../../src/engine/look';
import { plasma } from '../../src/engine/plasma';
import { generalityShare, temperature } from '../../src/engine/starColour';
import { burns, type Star } from '../../src/game/stars';

/** The quad reaches this far past the limb, in radii, so the anti-aliased rim has room. */
const EXTENT = 1.12;
/** The disc stands this share of a radius towards the eye: where a sphere's face would be, under the halo. */
const TOWARDS_EYE = 0.5;
/** The same numbers as the product's sphere (`knowledgeStars.ts`). */
const BURN_GAIN = 1.3;
const DIM_CONTRAST = 0.45;
/** Pixels of the rim that fade out, and the least coverage that is drawn (and writes depth). */
const RIM_PIXELS = 1.5;
const LEAST_COVERAGE = 0.02;

export class DiscStars {
  readonly sprite: Sprite;
  private readonly material = new SpriteNodeMaterial();
  private readonly elapsed = uniform(0);

  constructor(stars: readonly Star[]) {
    const tints = new Float32Array(stars.length * 4);
    const centres = new Float32Array(stars.length * 4);
    const seeds = new Float32Array(stars.length);
    stars.forEach((star, i) => {
      tints.set([...temperature(generalityShare(star.generality)), burns(star) ? 1 : 0], i * 4);
      centres.set([...star.position, starRadius(star.generality)], i * 4);
      seeds[i] = surfaceSeed(star.position);
    });
    this.build(
      new InstancedBufferAttribute(tints, 4),
      new InstancedBufferAttribute(centres, 4),
      new InstancedBufferAttribute(seeds, 1),
    );
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.sprite = new Sprite(this.material);
    this.sprite.count = stars.length;
    this.sprite.frustumCulled = false;
  }

  update(seconds: number): void {
    this.elapsed.value += seconds;
  }

  dispose(): void {
    this.material.dispose();
  }

  private build(
    tints: InstancedBufferAttribute,
    centres: InstancedBufferAttribute,
    seeds: InstancedBufferAttribute,
  ): void {
    const tint = instancedBufferAttribute<'vec4'>(tints, 'vec4');
    const centre = instancedBufferAttribute<'vec4'>(centres, 'vec4');
    const seed = instancedBufferAttribute<'float'>(seeds, 'float');
    const burn = tint.w;
    // The quad, as a patch of the sphere seen from the eye: x, y across, z towards the eye (view space).
    const across = uv()
      .sub(0.5)
      .mul(2 * EXTENT);
    const r = across.length();
    const facing = sqrt(max(float(1).sub(r.mul(r)), 0));
    const normalView = vec3(across.x, across.y, facing);
    // The plasma is painted on the ball in the world's axes, as on the instanced sphere.
    const normalWorld = cameraWorldMatrix.mul(vec4(normalView, 0)).xyz;
    const surface = plasma({
      normal: normalWorld,
      normalView,
      toCamera: vec3(0, 0, 1),
      flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
      seed,
      colour: tint.xyz,
      contrast: mix(float(DIM_CONTRAST), float(1), burn),
    });
    const gain = mix(float(KNOWLEDGE_STAR.dimBrightness), float(BURN_GAIN), burn);
    // How much of the pixel the disc covers: the distance to the limb over the radius's change per pixel.
    const coverage = float(1).sub(r).div(fwidth(r).mul(RIM_PIXELS)).clamp(0, 1);
    const m = this.material;
    m.positionNode = centre.xyz.add(
      cameraPosition.sub(centre.xyz).normalize().mul(centre.w.mul(TOWARDS_EYE)),
    );
    m.scaleNode = centre.w.mul(2 * EXTENT);
    m.colorNode = vec4(surface.mul(gain), coverage);
    m.transparent = true;
    m.depthWrite = true;
    m.alphaTest = LEAST_COVERAGE;
  }
}

/**
 * Show the sphere-less look: the product's star set draws the halos and (hidden here) the spheres; the discs
 * replace the spheres. Call after `stars.show(...)`.
 */
export function hideSpheres(stars: KnowledgeStars): void {
  stars.object.traverse((object) => {
    if ('isInstancedMesh' in object && object.isInstancedMesh === true) object.visible = false;
  });
}
