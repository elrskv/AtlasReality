// Probe 027: the links as camera-facing ribbons. One mesh holds every link of one kind in a cluster; each link
// is a quad whose four vertices carry its two ends, its colour and where along it they lie, and the vertex
// stage widens it across the view. The fragment stage then paints the filament of light: a soft glow with
// a thin core, brightest at the current star. All motion (shimmer, dashes, running lights) is computed there.

import {
  attribute,
  cameraPosition,
  cross,
  exp,
  float,
  fract,
  mix,
  modelWorldMatrixInverse,
  normalize,
  sin,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type UniformNode,
} from 'three/webgpu';
import type { Rgb } from '../../src/engine/look';
import type { LinkSpec } from './data';

/** The way under the cursor and the one it just left: the shaders light them by their number. */
export interface Hover {
  readonly cur: UniformNode<'float'>;
  readonly prev: UniformNode<'float'>;
  /** 0-1: how far the lighting of `cur` has come (and `prev` has gone out). */
  readonly k: UniformNode<'float'>;
}

export function makeHover(): Hover {
  return { cur: uniform(-1), prev: uniform(-1), k: uniform(1) };
}

export interface RibbonEnv {
  readonly time: UniformNode<'float'>;
  readonly hover: Hover;
  /** 1 in the dash mode, 0 in the flow mode: how bright the dashes of inactive ways are. */
  readonly dashOn: UniformNode<'float'>;
  /** How bright the dashes are at their best: less where there are many ways. */
  readonly dashGain: number;
  /** The simple mode: inactive ways are a faint static line, with no dashes. */
  readonly simple: boolean;
  /**
   * Many ways at the star (§136): the dashes go out longer near it and run sparser, so the centre does not
   * get busy. `false` keeps the first tuning (`?near=old`), for the comparison.
   */
  readonly crowd: boolean;
  /** Whether the route has running lights. */
  readonly lights: boolean;
  /**
   * The route's own line: `line` — a straight warm filament (§132); `filament` — the hover filament of
   * variant 1, warm and brighter (§137).
   */
  readonly route: 'line' | 'filament';
}

const WAY_HALF_WIDTH = 1.3;
const ROUTE_HALF_WIDTH = 1.2;
const LIT_GAIN = 1.8;
const FAR_SHARE = 0.25;
const DASH = { spacing: 7, speed: 1.3, farShare: 0.15 } as const;
const STATIC_GAIN = 0.045;
/** Near the current star the dashes are this share as bright, rising to full by 20% of the way out. */
const NEAR_SHARE = 0.35;
/** With many ways: nearly dark at the star, full only by 45% of the way out, dashes half as dense. */
const CROWD = { nearShare: 0.08, reach: 0.45, spacing: 14 } as const;
const ROUTE = {
  gain: 0.55,
  farShare: 0.6,
  spacing: 26,
  speed: 0.55,
  beadLength: 2.2,
  beadGain: 1.7,
} as const;
export const ROUTE_WARM: Rgb = [1.0, 0.72, 0.36];
const WHITE = vec3(1, 1, 1);

type Vec4Node = Node<'vec4'>;

/** A ribbon geometry: four vertices per link. */
function geometry(links: readonly LinkSpec[]): BufferGeometry {
  const n = links.length * 4;
  const position = new Float32Array(n * 3);
  const a = new Float32Array(n * 3);
  const b = new Float32Array(n * 3);
  const shape = new Float32Array(n * 4);
  const info = new Float32Array(n * 4);
  const colour = new Float32Array(n * 3);
  const index: number[] = [];
  links.forEach((link, i) => {
    for (let v = 0; v < 4; v++) {
      const at = i * 4 + v;
      const end = v >> 1;
      a.set(link.from, at * 3);
      b.set(link.to, at * 3);
      position.set(end === 0 ? link.from : link.to, at * 3);
      shape.set([end, (v & 1) * 2 - 1, link.index, link.isRoute ? 1 : 0], at * 4);
      info.set(
        [end === 0 ? link.fadeFrom : link.fadeTo, end === 0 ? link.flowFrom : link.flowTo, link.seed, 0],
        at * 4,
      );
      colour.set(link.colour, at * 3);
    }
    const o = i * 4;
    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('aA', new BufferAttribute(a, 3));
  g.setAttribute('aB', new BufferAttribute(b, 3));
  g.setAttribute('aShape', new BufferAttribute(shape, 4));
  g.setAttribute('aInfo', new BufferAttribute(info, 4));
  g.setAttribute('aColour', new BufferAttribute(colour, 3));
  g.setIndex(index);
  return g;
}

/** The ribbon's vertex: on the link at `t`, pushed sideways across the view by `halfWidth`. */
function expanded(halfWidth: number): Node<'vec3'> {
  const a = attribute<'vec3'>('aA', 'vec3');
  const b = attribute<'vec3'>('aB', 'vec3');
  const shape = attribute<'vec4'>('aShape', 'vec4');
  const p = mix(a, b, shape.x);
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const side = normalize(cross(b.sub(a), eye.sub(p)));
  return p.add(side.mul(shape.y).mul(halfWidth));
}

/** How lit a way is by the cursor, 0-1. */
function hoverAmount(index: Node<'float'>, hover: Hover): Node<'float'> {
  const now = index.sub(hover.cur).abs().lessThan(0.5).select(hover.k, float(0));
  const was = index.sub(hover.prev).abs().lessThan(0.5).select(float(1).sub(hover.k), float(0));
  return now.add(was);
}

function material(position: Node<'vec3'>, colour: Vec4Node): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.positionNode = position;
  m.colorNode = colour;
  m.transparent = true;
  m.depthWrite = false;
  m.side = DoubleSide;
  m.blending = AdditiveBlending;
  return m;
}

function wayColour(env: RibbonEnv): Vec4Node {
  const shape = attribute<'vec4'>('aShape', 'vec4');
  const info = attribute<'vec4'>('aInfo', 'vec4');
  const hue = attribute<'vec3'>('aColour', 'vec3');
  const u2 = shape.y.mul(shape.y);
  const core = exp(u2.mul(-50));
  const h = hoverAmount(shape.z, env.hover);
  const lit = h.mul(hoverFilament(u2, core, info, env.time));
  const lit3 = mix(hue, WHITE, core.mul(0.45)).mul(lit);
  const profile = exp(u2.mul(env.simple ? -10 : -14));
  const near = env.crowd
    ? mix(float(CROWD.nearShare), float(1), smoothstep(0, CROWD.reach, info.x))
    : mix(float(NEAR_SHARE), float(1), smoothstep(0, 0.2, info.x));
  const quiet = float(1).sub(h).mul(near);
  const fade = mix(float(1), float(DASH.farShare), info.x);
  if (env.simple) {
    return vec4(lit3.add(hue.mul(profile.mul(fade).mul(STATIC_GAIN).mul(quiet))), 1);
  }
  const spacing = env.crowd ? CROWD.spacing : DASH.spacing;
  const p = fract(
    info.y
      .div(spacing)
      .sub(env.time.mul(DASH.speed * (DASH.spacing / spacing)))
      .add(info.z),
  );
  // The same dash length at any spacing: sparser dashes have longer gaps, not longer strokes.
  const k = DASH.spacing / spacing;
  const dash = smoothstep(0, 0.15 * k, p).mul(float(1).sub(smoothstep(0.32 * k, 0.5 * k, p)));
  const dashed = profile.mul(dash).mul(fade).mul(env.dashGain).mul(env.dashOn).mul(quiet);
  return vec4(lit3.add(mix(hue, WHITE, 0.2).mul(dashed)), 1);
}

/** The route drawn as the hover filament is this much brighter than a way under the cursor. */
const ROUTE_FILAMENT_GAIN = 1.25;

/**
 * The hover filament of variant 1 at full light: a soft glow with a core, shimmering, fading to a quarter
 * at the far end. The way under the cursor and the route (§137) share it.
 */
function hoverFilament(
  u2: Node<'float'>,
  core: Node<'float'>,
  info: Node<'vec4'>,
  time: UniformNode<'float'>,
): Node<'float'> {
  const shimmer = sin(time.mul(1.3).add(info.y.mul(0.07)).add(info.z.mul(6.28)))
    .mul(0.12)
    .add(1);
  const along = mix(float(1), float(FAR_SHARE), info.x);
  return exp(u2.mul(-6)).mul(0.55).add(core.mul(0.7)).mul(along).mul(shimmer).mul(LIT_GAIN);
}

function routeColour(env: RibbonEnv): Vec4Node {
  const shape = attribute<'vec4'>('aShape', 'vec4');
  const info = attribute<'vec4'>('aInfo', 'vec4');
  const u2 = shape.y.mul(shape.y);
  const core = exp(u2.mul(-50));
  const along = mix(float(1), float(ROUTE.farShare), info.x);
  let light: Node<'float'> =
    env.route === 'filament'
      ? hoverFilament(u2, core, info, env.time).mul(ROUTE_FILAMENT_GAIN)
      : exp(u2.mul(-6)).mul(0.45).add(core.mul(0.85)).mul(along).mul(ROUTE.gain);
  if (env.lights) {
    const p = fract(info.y.div(ROUTE.spacing).sub(env.time.mul(ROUTE.speed)));
    const d = p.sub(0.5).mul(ROUTE.spacing).div(ROUTE.beadLength);
    light = light.add(
      exp(d.mul(d).negate())
        .mul(exp(u2.mul(-2.5)))
        .mul(ROUTE.beadGain)
        .mul(along),
    );
  }
  return vec4(mix(vec3(...ROUTE_WARM), WHITE, core.mul(0.5)).mul(light), 1);
}

export function waysRibbon(links: readonly LinkSpec[], env: RibbonEnv): Mesh {
  const mesh = new Mesh(geometry(links), material(expanded(WAY_HALF_WIDTH), wayColour(env)));
  mesh.frustumCulled = false;
  return mesh;
}

export function routeRibbon(links: readonly LinkSpec[], env: RibbonEnv): Mesh {
  const mesh = new Mesh(geometry(links), material(expanded(ROUTE_HALF_WIDTH), routeColour(env)));
  mesh.frustumCulled = false;
  return mesh;
}
