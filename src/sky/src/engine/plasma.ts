// The surface of a knowledge star in the «Космос» style (game design, section 10; probe 015 version 3,
// probe 021 for the close look): a ball of plasma that turns slowly, boiling granules, darker spots that
// drift, and a hotter heart in the star's own colour, reddening towards the limb.

import {
  abs,
  clamp,
  cos,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  mx_worley_noise_float,
  pow,
  sin,
  smoothstep,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Noise frequencies over the unit sphere: large turbulence, fine granules, spot fields. */
const TURBULENCE_FREQUENCY = 2.2;
const GRANULE_FREQUENCY = 40;
const SPOT_FREQUENCY = 3.2;
const TURBULENCE_OCTAVES = 4;
const SPOT_OCTAVES = 3;
const LACUNARITY = 2;
const OCTAVE_GAIN = 0.55;
/**
 * Heat of the surface: a base, minus the granules' cell walls, plus turbulence. Granules weigh more than in
 * probe 021 and turbulence less: large patches of deep plasma read as continents on a blue star.
 * The heat picks the colour: deep below `HOT_FROM`–`HOT_TO`, the star's own colour, white-hot above `WHITE_FROM`.
 */
const HEAT_BASE = 1;
const GRANULE_DEPTH = 0.55;
const TURBULENCE_DEPTH = 0.4;
const HEAT_MAX = 1.4;
const HOT_FROM = 0.2;
const HOT_TO = 0.9;
const WHITE_FROM = 0.95;
const WHITE_TO = 1.35;
/** White-hot plasma is the star's own colour this many times brighter (HDR): it blooms in its hue. */
const WHITE_HOT = 1.8;
/** Deep plasma: the star's colour squared, this dark: the same hue, darker and more saturated. */
const DEEP = 0.7;
/** Spots: where the spot field rises over this band, the plasma darkens this much. */
const SPOT_FROM = 0.5;
const SPOT_TO = 0.7;
const SPOT_DARKNESS = 0.6;
/** Limb: the power of the falloff, and the colour the edge shifts to. */
const LIMB_POWER = 0.45;
const EDGE_WARMTH = vec3(1.0, 0.45, 0.2);
/** Flow of the noise per unit of `flow`: three axes, so the plasma boils rather than slides. */
const FLOW = vec3(0.37, -0.27, 0.2);
/** The granules boil this many times faster than the turbulence; the spots drift this much slower. */
const GRANULE_FLOW = 9;
const SPOT_FLOW = 0.5;
/** The ball turns about its axis this many radians per unit of `flow`. */
const SPIN = 0.5;
/** Spreads a star's seed over the noise space, differently per axis, so neighbours look different. */
const SEED_SPREAD = vec3(7.31, 1.9, 3.17);

export interface PlasmaInputs {
  /** Unit normal in object space: where on the sphere. */
  readonly normal: Node<'vec3'>;
  /** Unit normal in view space and the direction to the camera, for the limb. */
  readonly normalView: Node<'vec3'>;
  readonly toCamera: Node<'vec3'>;
  /** Moves the noise and turns the ball: time × speed. */
  readonly flow: Node<'float'>;
  /** Makes each star's surface its own. */
  readonly seed: Node<'float'>;
  readonly colour: Node<'vec3'>;
  /** How much of the granules and spots shows, 0–1: a calm star keeps its colour with less of them. */
  readonly contrast?: Node<'float'>;
}

/** The normal turned about the y axis by `angle`: the ball spins. */
function spun(normal: Node<'vec3'>, angle: Node<'float'>): Node<'vec3'> {
  const c = cos(angle);
  const s = sin(angle);
  return vec3(normal.x.mul(c).sub(normal.z.mul(s)), normal.y, normal.x.mul(s).add(normal.z.mul(c)));
}

/** Colour of the surface, up to about 1: the caller's gain makes it HDR. */
export function plasma(inputs: PlasmaInputs): Node<'vec3'> {
  const p = spun(inputs.normal, inputs.flow.mul(SPIN)).add(SEED_SPREAD.mul(inputs.seed));
  const flow = FLOW.mul(inputs.flow);
  const granules = mx_worley_noise_float(p.mul(GRANULE_FREQUENCY).add(flow.mul(GRANULE_FLOW)));
  const turbulence = mx_fractal_noise_float(
    p.mul(TURBULENCE_FREQUENCY).add(flow),
    TURBULENCE_OCTAVES,
    LACUNARITY,
    OCTAVE_GAIN,
  );
  const spotField = mx_fractal_noise_float(
    p.mul(SPOT_FREQUENCY).sub(flow.mul(SPOT_FLOW)),
    SPOT_OCTAVES,
    LACUNARITY,
    OCTAVE_GAIN,
  );
  const rawHeat = clamp(
    float(HEAT_BASE).sub(granules.mul(GRANULE_DEPTH)).add(turbulence.mul(TURBULENCE_DEPTH)),
    0,
    HEAT_MAX,
  );
  const contrast = inputs.contrast ?? float(1);
  const heat = mix(float(HEAT_BASE), rawHeat, contrast);
  const deep = inputs.colour.mul(inputs.colour).mul(DEEP);
  const white = inputs.colour.mul(WHITE_HOT);
  const body = mix(deep, inputs.colour, smoothstep(HOT_FROM, HOT_TO, heat));
  const hot = mix(body, white, smoothstep(WHITE_FROM, WHITE_TO, heat));
  const spots = smoothstep(SPOT_FROM, SPOT_TO, spotField).mul(SPOT_DARKNESS).mul(contrast);
  const facing = clamp(abs(dot(inputs.normalView, inputs.toCamera)), 0, 1);
  const edge = mix(EDGE_WARMTH, vec3(1), facing);
  return hot.mul(edge).mul(pow(facing, LIMB_POWER)).mul(float(1).sub(spots));
}
