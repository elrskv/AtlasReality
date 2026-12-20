// The material of the knowledge stars' halos: one sprite per instance with a glow, turning rays and the
// ring of a star catching fire. Shared by the whole sky; a dim star's halo is the same, banked low.

import { cos, exp, float, instancedBufferAttribute, max, mix, sin, uv, vec3, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  SpriteNodeMaterial,
  type InstancedBufferAttribute,
  type UniformNode,
} from 'three/webgpu';
import { STAR_EMERGE_SECONDS } from '../core/emergence';
import { emergeShare } from '../core/emergenceNodes';
import { KNOWLEDGE_STAR } from '../core/look';
import { catching, FLASH_HALO, FLASH_RAYS, RING_GAIN, RING_RUN, RING_WIDTH } from '../core/ignition';
import { strained } from '../core/strain';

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

/** The per-instance buffers the halo reads. */
export interface HaloBuffers {
  readonly tints: InstancedBufferAttribute;
  readonly centres: InstancedBufferAttribute;
  readonly reveals: InstancedBufferAttribute;
  readonly strains: InstancedBufferAttribute;
  /** The moment each star begins to come out of the fog (`emergence.ts`). */
  readonly emerges: InstancedBufferAttribute;
}

/** The halo's material over `buffers`, on the sky's clock `elapsed`. */
export function haloMaterial(buffers: HaloBuffers, elapsed: UniformNode<'float'>): SpriteNodeMaterial {
  const tint = instancedBufferAttribute<'vec4'>(buffers.tints, 'vec4');
  const centre = instancedBufferAttribute<'vec4'>(buffers.centres, 'vec4');
  const caught = catching(elapsed, tint.w, instancedBufferAttribute<'float'>(buffers.reveals, 'float'));
  const { burn, ring } = caught;
  const strain = instancedBufferAttribute<'vec2'>(buffers.strains, 'vec2');
  const s = strained(strain.x, strain.y, elapsed, caught.flash);
  const phase = centre.x.mul(PHASE_SCALE_X).add(centre.z.mul(PHASE_SCALE_Z));
  // The rays turn slowly, each star from its own angle.
  const angle = elapsed.mul(RAY_TURN).add(phase);
  const flat = uv().sub(0.5).mul(2);
  const p = vec3(
    flat.x.mul(cos(angle)).sub(flat.y.mul(sin(angle))),
    flat.x.mul(sin(angle)).add(flat.y.mul(cos(angle))),
    0,
  );
  const r = flat.length();
  const breath = sin(elapsed.mul(BREATH_SPEED).add(phase)).mul(BREATH_DEPTH).add(1);
  const shiver = sin(elapsed.mul(SHIVER_SPEED).add(phase.mul(3)))
    .mul(SHIVER_DEPTH)
    .add(1);
  const glow = exp(r.mul(-GLOW_FALLOFF).div(breath));
  const rayX = exp(p.y.abs().mul(-RAY_THINNESS)).mul(exp(p.x.abs().mul(-RAY_LENGTH).mul(shiver)));
  const rayY = exp(p.x.abs().mul(-RAY_THINNESS)).mul(exp(p.y.abs().mul(-RAY_LENGTH).mul(shiver)));
  const rays = max(rayX, rayY)
    .mul(mix(float(DIM_RAYS), float(1), burn).add(s.flash.mul(FLASH_RAYS)))
    .mul(s.rays);
  // The ring runs from the star to the halo's edge as it fades.
  const ringAt = float(RING_FROM).add(ring.oneMinus().mul(RING_RUN));
  const wave = exp(r.sub(ringAt).div(RING_WIDTH).pow(2).negate()).mul(ring).mul(RING_GAIN);
  const light = glow
    .mul(mix(float(DIM_GLOW), float(1), burn).add(s.flash.mul(FLASH_HALO)))
    .mul(s.halo)
    .add(rays)
    .add(wave);
  // A star coming out of the fog: its halo grows with it and fades in.
  const share = emergeShare(
    elapsed,
    instancedBufferAttribute<'float'>(buffers.emerges, 'float'),
    STAR_EMERGE_SECONDS,
  );
  const m = new SpriteNodeMaterial();
  m.positionNode = centre.xyz;
  m.scaleNode = centre.w.mul(KNOWLEDGE_STAR.haloRadii).mul(share);
  // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
  m.colorNode = vec4(vec3(tint.xyz).mul(light).mul(HALO_GAIN).mul(share), 1);
  m.transparent = true;
  m.depthWrite = false;
  m.blending = AdditiveBlending;
  return m;
}
