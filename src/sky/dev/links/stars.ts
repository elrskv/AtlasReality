// Probe 027: the stars of a cluster. Every cluster draws its stars as one instanced sphere mesh and one
// instanced halo sprite, so a scene of sixty stars costs two draw calls and compiles one shader.

import {
  exp,
  instancedBufferAttribute,
  max,
  normalLocal,
  normalView,
  positionViewDirection,
  sin,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  SphereGeometry,
  Sprite,
  SpriteNodeMaterial,
  type UniformNode,
} from 'three/webgpu';
import { KNOWLEDGE_STAR } from '../../src/engine/look';
import { plasma } from '../../src/engine/plasma';
import type { Rgb } from '../../src/engine/look';
import type { Vec3 } from './data';

export interface StarDraw {
  readonly position: Vec3;
  readonly radius: number;
  readonly colour: Rgb;
  /** Brightness of the surface and of the halo. */
  readonly gain: number;
}

const HALO_GAIN = 2.6;

/** A cluster's stars: the spheres and their halos, to be added to the cluster's group. */
export interface StarObjects {
  readonly mesh: InstancedMesh;
  readonly halo: Sprite;
}

function sphere(stars: readonly StarDraw[], time: UniformNode<'float'>): InstancedMesh {
  const tints = new InstancedBufferAttribute(new Float32Array(stars.length * 4), 4);
  const material = new MeshBasicNodeMaterial();
  const tint = instancedBufferAttribute<'vec4'>(tints, 'vec4');
  const surface = plasma({
    normal: normalLocal,
    normalView,
    toCamera: positionViewDirection,
    flow: time.mul(KNOWLEDGE_STAR.plasmaSpeed),
    seed: tint.w.mul(13.7),
    colour: tint.xyz,
  });
  const gains = new InstancedBufferAttribute(new Float32Array(stars.length), 1);
  material.colorNode = vec4(surface.mul(instancedBufferAttribute<'float'>(gains, 'float')), 1);
  const mesh = new InstancedMesh(new SphereGeometry(1, 40, 20), material, stars.length);
  const matrix = new Matrix4();
  stars.forEach((star, i) => {
    matrix.makeScale(star.radius, star.radius, star.radius).setPosition(...star.position);
    mesh.setMatrixAt(i, matrix);
    tints.setXYZW(i, ...star.colour, (i + 1) * 0.37);
    gains.setX(i, star.gain);
  });
  mesh.frustumCulled = false;
  return mesh;
}

function halos(stars: readonly StarDraw[], time: UniformNode<'float'>): Sprite {
  const centres = new InstancedBufferAttribute(new Float32Array(stars.length * 4), 4);
  const tints = new InstancedBufferAttribute(new Float32Array(stars.length * 4), 4);
  stars.forEach((star, i) => {
    centres.setXYZW(i, ...star.position, star.radius * KNOWLEDGE_STAR.haloRadii);
    tints.setXYZW(i, ...star.colour, star.gain);
  });
  const centre = instancedBufferAttribute<'vec4'>(centres, 'vec4');
  const tint = instancedBufferAttribute<'vec4'>(tints, 'vec4');
  const phase = centre.x.mul(0.07).add(centre.z.mul(0.11));
  const q = uv().sub(0.5).mul(2);
  const breath = sin(time.mul(1.1).add(phase)).mul(0.12).add(1);
  const shiver = sin(time.mul(2.3).add(phase.mul(3)))
    .mul(0.3)
    .add(1);
  const glow = exp(q.length().mul(-11).div(breath));
  const rayX = exp(q.y.abs().mul(-140)).mul(exp(q.x.abs().mul(-6.4).mul(shiver)));
  const rayY = exp(q.x.abs().mul(-140)).mul(exp(q.y.abs().mul(-6.4).mul(shiver)));
  const material = new SpriteNodeMaterial();
  material.positionNode = centre.xyz;
  material.scaleNode = centre.w;
  material.colorNode = vec4(
    vec3(tint.xyz)
      .mul(glow.add(max(rayX, rayY)))
      .mul(tint.w)
      .mul(HALO_GAIN),
    1,
  );
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite, as in knowledgeStars.ts.
  const sprite = new Sprite(material);
  sprite.count = stars.length;
  sprite.frustumCulled = false;
  return sprite;
}

export function makeStars(stars: readonly StarDraw[], time: UniformNode<'float'>): StarObjects {
  return { mesh: sphere(stars, time), halo: halos(stars, time) };
}
