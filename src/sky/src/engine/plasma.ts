// The surface of a knowledge star in the «Космос» style (game design, section 10; probe 015 version 3,
// probe 021 for the close look): boiling granules, darker spots, a brighter limb fading to the edge.

import {
  abs,
  clamp,
  dot,
  float,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  pow,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Noise frequencies over the unit sphere: large cells, fine grain. */
const CELL_FREQUENCY = 2.6;
const GRAIN_FREQUENCY = 11;
const CELL_OCTAVES = 4;
/** How much cells and grain change the brightness. */
const CELL_DEPTH = 0.42;
const GRAIN_DEPTH = 0.12;
/** Spots appear where the cell noise is this low, and get this dark. */
const SPOT_LEVEL = -0.32;
const SPOT_DARKNESS = 0.45;
/** The darkest a spot gets: a spot is cooler plasma, never a black hole in the star. */
const SURFACE_FLOOR = 0.4;
/** Limb darkening: centre brightness and the power of the falloff. */
const LIMB_FLOOR = 0.55;
const LIMB_POWER = 0.45;
/** Fractal layers grow this much finer and this much weaker. */
const CELL_LACUNARITY = 2;
const CELL_GAIN = 0.5;
/** Spreads a star's seed over the noise space, differently per axis, so neighbours look different. */
const SEED_SPREAD_X = 7.31;
const SEED_SPREAD_Z = 3.17;
/** The grain boils this many times faster than the cells. */
const GRAIN_FLOW = 2;
/** How quickly a spot darkens below `SPOT_LEVEL`. */
const SPOT_SHARPNESS = 4;
/** Warm shift towards the edge: the limb reddens. */
const EDGE_WARMTH = vec3(1.05, 0.72, 0.5);

export interface PlasmaInputs {
  /** Unit normal in object space: where on the sphere. */
  readonly normal: Node<'vec3'>;
  /** Unit normal in view space and the direction to the camera, for the limb. */
  readonly normalView: Node<'vec3'>;
  readonly toCamera: Node<'vec3'>;
  /** Moves the noise: time × speed. */
  readonly flow: Node<'float'>;
  /** Makes each star's surface its own. */
  readonly seed: Node<'float'>;
  readonly colour: Node<'vec3'>;
  /** How much of the cells, grain and spots shows, 0–1: a calm star keeps its shape with less of them. */
  readonly contrast?: Node<'float'>;
}

/** Colour of the surface (HDR, may exceed 1). */
export function plasma(inputs: PlasmaInputs): Node<'vec3'> {
  const offset = vec3(inputs.seed.mul(SEED_SPREAD_X), inputs.flow, inputs.seed.mul(SEED_SPREAD_Z));
  const cellPoint = inputs.normal.mul(CELL_FREQUENCY).add(offset);
  const cells = mx_fractal_noise_float(cellPoint, CELL_OCTAVES, CELL_LACUNARITY, CELL_GAIN);
  const grain = mx_noise_float(inputs.normal.mul(GRAIN_FREQUENCY).add(offset.mul(GRAIN_FLOW)));
  const spots = clamp(cells.sub(SPOT_LEVEL).negate().mul(SPOT_SHARPNESS), 0, 1).mul(SPOT_DARKNESS);
  const raw = max(float(1).add(cells.mul(CELL_DEPTH)).add(grain.mul(GRAIN_DEPTH)).sub(spots), SURFACE_FLOOR);
  const surface = inputs.contrast === undefined ? raw : mix(float(1), raw, inputs.contrast);
  const facing = clamp(abs(dot(inputs.normalView, inputs.toCamera)), 0, 1);
  const limb = mix(float(LIMB_FLOOR), float(1), pow(facing, LIMB_POWER));
  const tint = mix(inputs.colour.mul(EDGE_WARMTH), inputs.colour, facing);
  return tint.mul(surface).mul(limb);
}
