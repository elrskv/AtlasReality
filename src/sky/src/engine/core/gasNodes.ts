// The gas's shared nodes: its colour by density and hue, and its sway. The nebula draws with them, and
// the answer's fog will too.

import { mix, sin, smoothstep, vec3 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { NEBULA } from './look';

/** Flow: how far (box units) and how finely the gas sways. */
const SWAY_REACH = 0.012;
const SWAY_FREQUENCY = 6;
/** Phase speed of the sway, per unit of `NEBULA.flow`. */
const SWAY_SPEED = 10;
/** Density where the pale core colour takes over. */
const CORE_FROM = 0.6;
/** Hue between these blends cold into warm (probe 021: a smooth mix, no hard regions). */
const HUE_LOW = 0.2;
const HUE_HIGH = 0.8;

/** How far the gas has swayed at box point `p`, `elapsed` seconds into the sky's clock. */
export function gasSway(p: Node<'vec3'>, elapsed: UniformNode<'float'>): Node<'vec3'> {
  const t = elapsed.mul(NEBULA.flow * SWAY_FREQUENCY * SWAY_SPEED);
  return sin(p.yzx.mul(SWAY_FREQUENCY).add(t)).mul(SWAY_REACH);
}

/** Cold teal blending into warm rose by hue, a pale core where the gas is thick. */
export function gasColour(density: Node<'float'>, hue: Node<'float'>): Node<'vec3'> {
  const edge = mix(vec3(...NEBULA.cold), vec3(...NEBULA.warm), smoothstep(HUE_LOW, HUE_HIGH, hue));
  return mix(edge, vec3(...NEBULA.core), smoothstep(CORE_FROM, 1, density));
}
