// The shader of the answer's fog (F001 1.4, clarification 27): a short ray march through a box round the
// fog's parts. Where the fog stands and how thick it is, is the game's (`game/answerFog.ts`): up to
// `FOG_PARTS` soft clouds, each a centre and a radius with a density, summed and cut at the maximum. The
// noise and the colours are the nebula's own: its volume texture and its `gasColour` and `gasSway` nodes.
// The result is premultiplied light and the share of what lies behind that it covers, like the nebula's.

import {
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  Fn,
  fract,
  Loop,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  screenCoordinate,
  smoothstep,
  texture3D,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, Texture, UniformArrayNode, UniformNode } from 'three/webgpu';
import { FOG_MAX_DENSITY, FOG_PARTS, FOG_RADIUS, FOG_SOFT_EDGE } from '../../game/reveal/answerFog';
import { gasColour, gasSway } from '../core/gasNodes';
import { ANSWER_FOG } from '../core/look';

/** Interleaved gradient noise (Jimenez 2014), as the nebula's: a per-pixel jitter of the first step. */
const IGN_WEIGHTS = [0.06711056, 0.00583715] as const;
const IGN_SCALE = 52.9829189;
/** Gas whose hue noise is above this much is thick fog; below it, thin (a smooth step over this span). */
const THICK_FROM = 0.3;
const THICK_TO = 0.7;
/** How much of the volume's own density thickens the fog on top of its hue noise. */
const GAS_SHARE = 0.6;
/** Pale tint the gas's own cold and warm tones are mixed with: fog is mist, not a second nebula. */
const MIST_COLOUR = [0.8, 0.85, 1] as const;

/** What the fog's shader reads, set from the CPU every frame. */
export interface FogUniforms {
  /** x, y, z of the centre of each part and its radius (w). */
  readonly bodies: UniformArrayNode<'vec4'>;
  /** The density of each part at its centre. */
  readonly densities: UniformArrayNode<'float'>;
  /** The box round the parts, world units. */
  readonly boxMin: UniformNode<'vec3'>;
  readonly boxMax: UniformNode<'vec3'>;
  /** The fog's own clock, seconds: the noise sways with it. */
  readonly elapsed: UniformNode<'float'>;
}

/** 0-1 → 0-1 → 0 on and on: the volume is mirrored at its edges, so a repeat has no seam. */
const mirrored = (x: Node<'vec3'>): Node<'vec3'> => float(1).sub(abs(float(1).sub(fract(x.mul(0.5)).mul(2))));

/** The density of the whole fog at world point `p`: the sum of the parts, each soft over its outer third, cut at the maximum. */
function partsDensity(p: Node<'vec3'>, u: FogUniforms): Node<'float'> {
  const sum = float(0).toVar();
  // The loop's own `i` hides the march's: `p` must be a variable, not the expression that names the march's `i`.
  Loop(FOG_PARTS, ({ i }) => {
    const body = u.bodies.element(i);
    const ratio = p.sub(body.xyz).length().div(max(body.w, 1));
    const share = smoothstep(1 - FOG_SOFT_EDGE, 1, ratio).oneMinus();
    sum.addAssign(u.densities.element(i).mul(share));
  });
  return min(sum, FOG_MAX_DENSITY);
}

/** The nebula's gas at world point `p`: density (x), hue (y) and dust (z), the volume swaying as the nebula's does. */
function gasAt(volume: Texture, p: Node<'vec3'>, elapsed: UniformNode<'float'>): Node<'vec3'> {
  const q = p.div(ANSWER_FOG.noiseSize);
  // An explicit level: implicit derivatives are undefined in the divergent loop.
  return texture3D(volume, mirrored(q.add(gasSway(q, elapsed)))).level(float(0)).xyz;
}

/** The share of the fog's density the noise leaves at `gas`: thick where the gas is, never below the floor. */
function noiseShare(gas: Node<'vec3'>): Node<'float'> {
  const thick = smoothstep(THICK_FROM, THICK_TO, gas.y).add(gas.x.mul(GAS_SHARE));
  return mix(float(ANSWER_FOG.noiseFloor), float(1), clamp(thick, 0, 1));
}

/** The colour of one pixel of the box: the light the fog along its ray sends to the camera, premultiplied. */
export function fogMarch(volume: Texture, u: FogUniforms, steps: number): Node<'vec4'> {
  // Optical depth across a part's diameter at full density is `extinction` times that density.
  const perUnit = ANSWER_FOG.extinction / (2 * FOG_RADIUS);
  return Fn(() => {
    const ray = normalize(positionWorld.sub(cameraPosition));
    const toLow = u.boxMin.sub(cameraPosition).div(ray);
    const toHigh = u.boxMax.sub(cameraPosition).div(ray);
    const near = max(max(min(toLow, toHigh).x, min(toLow, toHigh).y), min(toLow, toHigh).z);
    const far = min(min(max(toLow, toHigh).x, max(toLow, toHigh).y), max(toLow, toHigh).z);
    const start = max(near, 0);
    const step = max(far.sub(start), 0).div(steps);
    const jitter = fract(fract(dot(screenCoordinate.xy, vec2(...IGN_WEIGHTS))).mul(IGN_SCALE));
    const light = vec3(0).toVar();
    const clear = float(1).toVar();
    Loop(steps, ({ i }) => {
      const p = cameraPosition.add(ray.mul(start.add(step.mul(float(i).add(jitter))))).toVar();
      const gas = gasAt(volume, p, u.elapsed);
      const thick = partsDensity(p, u);
      const depth = thick.mul(noiseShare(gas)).mul(perUnit).mul(step);
      const tone = gasColour(thick.div(FOG_MAX_DENSITY), gas.y);
      const colour = mix(tone, vec3(...MIST_COLOUR), ANSWER_FOG.mist);
      light.addAssign(colour.mul(depth).mul(ANSWER_FOG.glow).mul(clear));
      clear.mulAssign(exp(depth.negate()));
    });
    return vec4(light, clear.oneMinus());
  })();
}
