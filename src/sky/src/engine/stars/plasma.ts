// The surface of a knowledge star in the «Космос» style (game design, section 10; probe 015 version 3; the
// look of probe 021's close-up, our own scheme — article 27). The ball turns slowly; its plasma is carried
// by a slow warp, so it flows rather than slides; granules are bright cells parted by dark lanes where a
// fine noise crosses zero; spots are where the large field runs low. Brightness picks the saturation: dim
// plasma is the star's own hue raised to a higher power — deeper — and hot plasma to a lower one — paler.
// The hue is then brought to luminance 1, so brightness is the field's alone. The limb darkens and warms.

import {
  abs,
  clamp,
  max,
  cos,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_noise_vec3,
  pow,
  sin,
  smoothstep,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/** The warp that carries the plasma: its frequency, reach and the speed it changes at. */
const WARP_FREQUENCY = 1.6;
const WARP_REACH = 0.35;
const WARP_FLOW = vec3(0.21, 0.33, -0.17);
/** Large field: brightness patches and spots. */
const FIELD_FREQUENCY = 2.4;
const FIELD_OCTAVES = 3;
const FIELD_LACUNARITY = 2.1;
const FIELD_GAIN = 0.5;
const FIELD_DEPTH = 0.5;
/** Granules: a fine noise; within `LANE_WIDTH` of its zero lies a dark lane, this dark. */
const GRANULE_FREQUENCY = 18;
const GRANULE_FLOW = 3;
const LANE_WIDTH = 0.22;
const LANE_DARKNESS = 0.35;
/** Spots: where the large field falls below `SPOT_LEVEL`, darkening over `SPOT_SOFTNESS` to this much. */
const SPOT_LEVEL = -0.3;
const SPOT_SOFTNESS = 0.2;
const SPOT_DARKNESS = 0.55;
/** Brightness of the plasma between these maps to the power of the hue: deep (dim) … pale (hot). */
const DIM_POWER = 2.2;
const HOT_POWER = 0.55;
const POWER_FROM = 0.35;
const POWER_TO = 1.35;
/** Limb: brightness at the very edge and how quickly it rises; the hue the edge warms towards. */
const LIMB_EDGE = 0.35;
const LIMB_RISE = 0.7;
const EDGE_WARMTH = vec3(1.0, 0.55, 0.3);
/** The ball turns this many radians per unit of `flow`. */
const SPIN = 0.5;
/** Spreads a star's seed over the noise space, differently per axis, so neighbours look different. */
const SEED_SPREAD = vec3(7.31, 1.9, 3.17);

export interface PlasmaInputs {
  /** Unit normal in object space: where on the sphere. */
  readonly normal: Node<'vec3'>;
  /** Unit normal in view space and the direction to the camera, for the limb. */
  readonly normalView: Node<'vec3'>;
  readonly toCamera: Node<'vec3'>;
  /** Moves the plasma and turns the ball: time × speed. */
  readonly flow: Node<'float'>;
  /** Makes each star's surface its own. */
  readonly seed: Node<'float'>;
  /** The star's hue, each channel 0–1. */
  readonly colour: Node<'vec3'>;
  /** How much of the granules and spots shows, 0–1: a calm star keeps its colour with less of them. */
  readonly contrast?: Node<'float'>;
}

/** Rec. 709 luminance weights, and the least luminance a hue is taken to have (a deep blue is not black). */
const LUMA = vec3(0.2126, 0.7152, 0.0722);
const LEAST_LUMA = 0.05;

/** `colour` scaled to luminance 1: every hue as bright as any other (bloom starts from a luminance). */
function unitLuminance(colour: Node<'vec3'>): Node<'vec3'> {
  return colour.div(max(dot(colour, LUMA), LEAST_LUMA));
}

/** The normal turned about the y axis by `angle`: the ball spins. */
function spun(normal: Node<'vec3'>, angle: Node<'float'>): Node<'vec3'> {
  const c = cos(angle);
  const s = sin(angle);
  return vec3(normal.x.mul(c).sub(normal.z.mul(s)), normal.y, normal.x.mul(s).add(normal.z.mul(c)));
}

/** Brightness of the plasma at `p` (about 0.2–1.5) before the limb. */
function brightness(p: Node<'vec3'>, flow: Node<'float'>, contrast: Node<'float'>): Node<'float'> {
  const carried = p.add(mx_noise_vec3(p.mul(WARP_FREQUENCY).add(WARP_FLOW.mul(flow))).mul(WARP_REACH));
  const field = mx_fractal_noise_float(
    carried.mul(FIELD_FREQUENCY),
    FIELD_OCTAVES,
    FIELD_LACUNARITY,
    FIELD_GAIN,
  );
  const fine = mx_noise_float(carried.mul(GRANULE_FREQUENCY).add(flow.mul(GRANULE_FLOW)));
  const lanes = smoothstep(0, LANE_WIDTH, abs(fine)).oneMinus().mul(LANE_DARKNESS);
  const spots = smoothstep(0, SPOT_SOFTNESS, field.sub(SPOT_LEVEL).negate()).mul(SPOT_DARKNESS);
  const raw = float(1).add(field.mul(FIELD_DEPTH)).sub(lanes).mul(float(1).sub(spots));
  return mix(float(1), raw, contrast);
}

/**
 * Colour of the surface. Its luminance is the plasma's brightness (about 0.2–1.5) times the limb, whatever
 * the star's hue: the caller's gain is a luminance, so a blue star and an orange one bloom at the same gain.
 */
export function plasma(inputs: PlasmaInputs): Node<'vec3'> {
  const p = spun(inputs.normal, inputs.flow.mul(SPIN)).add(SEED_SPREAD.mul(inputs.seed));
  const light = brightness(p, inputs.flow, inputs.contrast ?? float(1));
  const power = mix(float(DIM_POWER), float(HOT_POWER), smoothstep(POWER_FROM, POWER_TO, light));
  // Normalised after the power: the power changes the hue's luminance from cell to cell.
  const hue = unitLuminance(pow(inputs.colour, vec3(power)));
  const facing = clamp(abs(dot(inputs.normalView, inputs.toCamera)), 0, 1);
  const limb = mix(float(LIMB_EDGE), float(1), pow(facing, LIMB_RISE));
  return hue
    .mul(light)
    .mul(limb)
    .mul(mix(EDGE_WARMTH, vec3(1), facing));
}
