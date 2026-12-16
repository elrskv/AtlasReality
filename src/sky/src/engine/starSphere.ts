// The material of the knowledge stars' spheres: a ball of plasma per instance, burning or dim, lit on
// the side facing the author's star, strained while its card is being written.

import {
  attribute,
  float,
  max,
  mix,
  normalLocal,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import { KNOWLEDGE_STAR } from './look';
import { plasma } from './plasma';
import { catching, FLASH_COLOUR, FLASH_SURFACE } from './reveal';
import { strained } from './strain';

/** Luminance of a burning surface, whatever its hue: its hot cells bloom. */
const BURN_GAIN = 1.3;
/**
 * The author's star lights the knowledge stars nearer than LIT_REACH world units on the side facing it
 * (spec F001, clarification 14): by LIT_GAIN at the touching distance, fading to nothing at LIT_REACH.
 */
const LIT_REACH = 300;
const LIT_GAIN = 0.9;
/** How much of the plasma's pattern shows on a dim star: enough to read as a ball, not as a spotted one. */
const DIM_CONTRAST = 0.45;
/** Turns a star's position into the seed of its surface: neighbours look different. */
export const SEED_SCALE_X = 0.0137;
export const SEED_SCALE_Z = 0.0274;

/** The author's star as a lamp: where (world units), its colour, how strongly it shines (0 is off). */
export interface Lamp {
  readonly at: UniformNode<'vec3'>;
  readonly colour: UniformNode<'vec3'>;
  readonly strength: UniformNode<'float'>;
}

/** The author's star's light on the side of a star facing it; nothing beyond LIT_REACH or when it is off. */
function lit(lamp: Lamp, surface: Node<'vec3'>): Node<'vec3'> {
  const toLamp = lamp.at.sub(positionWorld);
  const away = toLamp.length();
  const facing = max(normalWorld.dot(toLamp.div(max(away, 1e-3))), 0);
  const near = smoothstep(0, LIT_REACH, away).oneMinus();
  return surface.mul(lamp.colour).mul(facing.mul(near).mul(lamp.strength).mul(LIT_GAIN));
}

/** The sphere's material over the per-instance attributes `tint`, `centre`, `reveal` and `strain`. */
export function sphereMaterial(elapsed: UniformNode<'float'>, lamp: Lamp): MeshBasicNodeMaterial {
  const tint = attribute<'vec4'>('tint', 'vec4');
  const centre = attribute<'vec4'>('centre', 'vec4');
  const caught = catching(elapsed, tint.w, attribute<'float'>('reveal', 'float'));
  const { burn } = caught;
  const strain = attribute<'vec2'>('strain', 'vec2');
  const s = strained(strain.x, strain.y, elapsed, caught.flash);
  const material = new MeshBasicNodeMaterial();
  const surface = plasma({
    normal: normalLocal,
    normalView,
    toCamera: positionViewDirection,
    flow: elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
    seed: centre.x.mul(SEED_SCALE_X).add(centre.z.mul(SEED_SCALE_Z)),
    colour: tint.xyz,
    contrast: mix(float(DIM_CONTRAST), float(1), burn),
  });
  // A star not yet visited is the same ball of plasma, banked low: cells, spots and the darker limb
  // keep it round (a flat fill read as a disc that had not loaded). A visited one burns and blooms.
  const gain = mix(float(KNOWLEDGE_STAR.dimBrightness), float(BURN_GAIN), burn);
  const flashed = vec3(...FLASH_COLOUR).mul(s.flash.mul(FLASH_SURFACE));
  material.colorNode = vec4(surface.mul(gain).mul(s.core).add(flashed).add(lit(lamp, surface)), 1);
  return material;
}
