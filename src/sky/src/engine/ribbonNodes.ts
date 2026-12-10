// Shader nodes shared by every link ribbon (F001 1.3, clarification 26): the vertex that turns a link into a
// band facing the camera, the profile across it, the fading with distance, and the look of a route with its
// running lights. The nodes only read attributes by name and uniforms; the buffers that fill the attributes
// (`ribbonBuffers.ts`) and the meshes (`ribbons.ts`) live elsewhere. Every number comes from `LINK`.

import {
  attribute,
  cameraPosition,
  cross,
  exp,
  float,
  fract,
  max,
  mix,
  modelWorldMatrixInverse,
  positionView,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  DoubleSide,
  MeshBasicNodeMaterial,
  type Node,
  type UniformNode,
} from 'three/webgpu';
import { LINK, ROUTE_COLOUR, THREAD } from './look';

/** The names of the vertex attributes of a ribbon: the buffers write them, the nodes read them. */
export const RIBBON_ATTRIBUTE = {
  /** vec3: the two ends of the link; the vertex's own `position` is the end it belongs to. */
  from: 'linkFrom',
  to: 'linkTo',
  /** vec4: share of the way (0 or 1), side (−1 or +1), slot of the way for the glow (−1: none), still (0 or 1). */
  shape: 'linkShape',
  /** vec2: run coordinate in world units, phase shift 0–1. */
  flow: 'linkFlow',
  /** vec3: colour. */
  colour: 'linkColour',
} as const;

/** The ribbon's attributes as nodes. */
export interface RibbonShape {
  readonly from: Node<'vec3'>;
  readonly to: Node<'vec3'>;
  /** Share of the way, 0 at the first end, 1 at the second. */
  readonly along: Node<'float'>;
  /** Across the ribbon, −1…1; its square is what the profiles use. */
  readonly side: Node<'float'>;
  readonly slot: Node<'float'>;
  /** 1 for a ribbon that does not move. */
  readonly still: Node<'float'>;
  readonly flow: Node<'float'>;
  readonly phase: Node<'float'>;
  readonly hue: Node<'vec3'>;
}

export function ribbonShape(): RibbonShape {
  const shape = attribute<'vec4'>(RIBBON_ATTRIBUTE.shape, 'vec4');
  const flow = attribute<'vec2'>(RIBBON_ATTRIBUTE.flow, 'vec2');
  return {
    from: attribute<'vec3'>(RIBBON_ATTRIBUTE.from, 'vec3'),
    to: attribute<'vec3'>(RIBBON_ATTRIBUTE.to, 'vec3'),
    along: shape.x,
    side: shape.y,
    slot: shape.z,
    still: shape.w,
    flow: flow.x,
    phase: flow.y,
    hue: attribute<'vec3'>(RIBBON_ATTRIBUTE.colour, 'vec3'),
  };
}

/**
 * World units per unit of distance per screen pixel: 2·tan(fov/2) / height in pixels (not fov / height, which is
 * some 10 % thin at wide angles). The engine sets it on resize.
 */
export function makePixelAngle(): UniformNode<'float'> {
  return uniform(0);
}

/**
 * Draws: the vertex of a link ribbon, on the link at `along` and pushed sideways across the view by
 * `halfWidth` world units, or by the least half-width in pixels where that is more (so far ribbons stay
 * whole instead of breaking into shimmer).
 */
export function ribbonPosition(halfWidth: number, pixelAngle: UniformNode<'float'>): Node<'vec3'> {
  const s = ribbonShape();
  const point = mix(s.from, s.to, s.along);
  const toEye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(point);
  const leastHalf = toEye.length().mul(pixelAngle).mul(LINK.minHalfPixels);
  // With the eye on the line of the link the cross product is zero: the ribbon folds to a line, never NaN.
  const side = cross(s.to.sub(s.from), toEye);
  const across = side.div(max(side.length(), float(LINK.leastCross)));
  return point.add(across.mul(s.side).mul(max(float(halfWidth), leastHalf)));
}

/** Draws: a soft band across the ribbon, 1 on its axis, going out by `exp(-falloff * side²)`. */
export function crossProfile(side: Node<'float'>, falloff: number): Node<'float'> {
  return exp(side.mul(side).mul(-falloff));
}

/** Draws: the share of light a ribbon keeps at this distance from the eye (as the threads of 1.2 did). */
export function distanceShare(): Node<'float'> {
  const away = smoothstep(THREAD.fadeFrom, THREAD.fadeTo, positionView.z.negate());
  return mix(float(1), float(THREAD.farShare), away);
}

/** The additive material of a ribbon: light added over the frame, behind nothing, seen from both sides. */
export function ribbonMaterial(position: Node<'vec3'>, colour: Node<'vec4'>): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.positionNode = position;
  material.colorNode = colour;
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  material.blending = AdditiveBlending;
  return material;
}

/**
 * Draws: the route of a question: a warm line, fainter to the far end of each step, with a light running
 * along it every `route.spacing` world units in the order of the steps (the flow coordinate grows along the
 * route, so lights pass from step to step without a jump). Fades with distance.
 */
export function routeLook(time: UniformNode<'float'>): Node<'vec4'> {
  const s = ribbonShape();
  const R = LINK.route;
  const profile = crossProfile(s.side, R.glowFalloff);
  const core = crossProfile(s.side, R.coreFalloff);
  const along = mix(float(1), float(R.farShare), s.along);
  const line = profile.mul(R.glow).add(core.mul(R.core)).mul(along).mul(R.gain);
  const running = fract(s.flow.div(R.spacing).sub(time.mul(R.speed)));
  const reach = running.sub(R.beadAt).mul(R.spacing).div(R.beadLength);
  const bead = exp(reach.mul(reach).negate())
    .mul(crossProfile(s.side, R.beadFalloff))
    .mul(R.beadGain)
    .mul(along);
  const colour = mix(vec3(...ROUTE_COLOUR), vec3(1, 1, 1), core.mul(R.coreWhite));
  return vec4(colour.mul(line.add(bead)).mul(distanceShare()), 1);
}
