// The surface of a knowledge star: a ball of plasma per instance, burning or dim, lit on the side facing the
// author's star, strained while its card is being written. `starFace` is the colour, whatever draws the ball:
// the sphere's mesh here, or a disc whose shader rebuilds the ball (`starDisc.ts`).

import {
  attribute,
  float,
  max,
  mix,
  normalLocal,
  normalView,
  normalWorld,
  positionLocal,
  positionViewDirection,
  positionWorld,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import { STAR_EMERGE_SECONDS } from '../core/emergence';
import { emergeShare } from '../core/emergenceNodes';
import { KNOWLEDGE_STAR } from '../core/look';
import { plasma } from './plasma';
import { catching, FLASH_COLOUR, FLASH_SURFACE } from '../core/ignition';
import { strained } from '../core/strain';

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

/** What each instance carries: colour and burning (w), centre and radius (w), reveal moment, strain. */
export interface StarAttributes {
  readonly tint: Node<'vec4'>;
  readonly centre: Node<'vec4'>;
  readonly reveal: Node<'float'>;
  readonly strain: Node<'vec2'>;
  /** The moment the star begins to come out of the fog (`emergence.ts`; `NO_EMERGE`: it is whole). */
  readonly emerge: Node<'float'>;
}

/** Where on the ball a fragment is: the normal in the object's axes, in view space and in the world's, and the point. */
export interface BallPoint {
  readonly local: Node<'vec3'>;
  readonly view: Node<'vec3'>;
  readonly toCamera: Node<'vec3'>;
  readonly world: Node<'vec3'>;
  readonly point: Node<'vec3'>;
}

/** The author's star's light on the side of a star facing it; nothing beyond LIT_REACH or when it is off. */
function lit(lamp: Lamp, surface: Node<'vec3'>, ball: BallPoint): Node<'vec3'> {
  const toLamp = lamp.at.sub(ball.point);
  const away = toLamp.length();
  const facing = max(ball.world.dot(toLamp.div(max(away, 1e-3))), 0);
  const near = smoothstep(0, LIT_REACH, away).oneMinus();
  return surface.mul(lamp.colour).mul(facing.mul(near).mul(lamp.strength).mul(LIT_GAIN));
}

/** The colour of the ball at `ball`, from the instance's `star` attributes, on the sky's clock `elapsed`. */
export function starFace(
  star: StarAttributes,
  ball: BallPoint,
  elapsed: UniformNode<'float'>,
  lamp: Lamp,
): Node<'vec3'> {
  const { tint, centre } = star;
  const caught = catching(elapsed, tint.w, star.reveal);
  const { burn } = caught;
  const s = strained(star.strain.x, star.strain.y, elapsed, caught.flash);
  const surface = plasma({
    normal: ball.local,
    normalView: ball.view,
    toCamera: ball.toCamera,
    flow: elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
    seed: centre.x.mul(SEED_SCALE_X).add(centre.z.mul(SEED_SCALE_Z)),
    colour: tint.xyz,
    contrast: mix(float(DIM_CONTRAST), float(1), burn),
  });
  // A star not yet visited is the same ball of plasma, banked low: cells, spots and the darker limb
  // keep it round (a flat fill read as a disc that had not loaded). A visited one burns and blooms.
  const gain = mix(float(KNOWLEDGE_STAR.dimBrightness), float(BURN_GAIN), burn);
  const flashed = vec3(...FLASH_COLOUR).mul(s.flash.mul(FLASH_SURFACE));
  return surface
    .mul(gain)
    .mul(s.core)
    .add(flashed)
    .add(lit(lamp, surface, ball));
}

/** The sphere's material over the per-instance attributes `tint`, `centre`, `reveal` and `strain`. */
export function sphereMaterial(elapsed: UniformNode<'float'>, lamp: Lamp): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const star: StarAttributes = {
    tint: attribute<'vec4'>('tint', 'vec4'),
    centre: attribute<'vec4'>('centre', 'vec4'),
    reveal: attribute<'float'>('reveal', 'float'),
    strain: attribute<'vec2'>('strain', 'vec2'),
    emerge: attribute<'float'>('emerge', 'float'),
  };
  const ball: BallPoint = {
    local: normalLocal,
    view: normalView,
    toCamera: positionViewDirection,
    world: normalWorld,
    point: positionWorld,
  };
  // The ball comes out of the fog growing from its centre and from the dark. The instance's matrix is applied
  // before `positionNode`: `positionLocal` is already the world point, so the ball is scaled about its centre.
  const share = emergeShare(elapsed, star.emerge, STAR_EMERGE_SECONDS);
  material.positionNode = star.centre.xyz.add(positionLocal.sub(star.centre.xyz).mul(share));
  material.colorNode = vec4(starFace(star, ball, elapsed, lamp).mul(share), 1);
  return material;
}
